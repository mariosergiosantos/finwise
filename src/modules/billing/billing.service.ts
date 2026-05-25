import { FamilyMemberStatus, PlanType, SubscriptionStatus } from '@prisma/client';
import type { FeatureKey } from '../../lib/feature-keys';
import { billingServiceSyncClient } from '../../lib/billing-service-sync.client';
import { prisma } from '../../lib/prisma';
import { redis } from '../../lib/redis';

export interface PlanFeatureInfo {
  featureKey: string;
  limit: number | null; // null = ilimitado
}

export interface SubscriptionInfo {
  planType: PlanType;
  effectivePlanType: PlanType; // pode diferir se usuário é membro de família
  planName: string;
  status: SubscriptionStatus;
  features: PlanFeatureInfo[];
  hadTrial: boolean;
  trialEndsAt: string | null;
  daysLeftInTrial: number | null;
  isFamilyMember: boolean;
  familyGroupId: string | null;
  isFamilyOwner: boolean;
}

const CACHE_TTL = 300; // 5 minutos

function cacheKey(userId: string): string {
  return `subscription:${userId}`;
}

export class SubscriptionService {
  private async syncUserSubscription(userId: string): Promise<void> {
    const subscription = await prisma.userSubscription.findUnique({
      where: { userId },
      select: {
        userId: true,
        planId: true,
        status: true,
        trialEndsAt: true,
        hadTrial: true,
      },
    });

    if (!subscription) return;

    await billingServiceSyncClient.syncUserSubscription({
      userId: subscription.userId,
      planId: subscription.planId,
      status: subscription.status,
      trialEndsAt: subscription.trialEndsAt ?? null,
      hadTrial: subscription.hadTrial,
    });
  }

  private async syncFamilyGroup(ownerId: string): Promise<void> {
    const group = await prisma.familyGroup.findUnique({
      where: { ownerId },
      select: { ownerId: true, maxMembers: true },
    });

    if (!group) return;

    await billingServiceSyncClient.syncFamilyGroup({
      ownerId: group.ownerId,
      maxMembers: group.maxMembers,
    });
  }

  private async syncFamilyMember(memberId: string): Promise<void> {
    const member = await prisma.familyMember.findUnique({
      where: { id: memberId },
      select: {
        id: true,
        familyGroupId: true,
        userId: true,
        status: true,
        invitedAt: true,
        joinedAt: true,
      },
    });

    if (!member) return;

    await billingServiceSyncClient.syncFamilyMember({
      id: member.id,
      familyGroupId: member.familyGroupId,
      userId: member.userId,
      status: member.status,
      invitedAt: member.invitedAt ?? null,
      joinedAt: member.joinedAt ?? null,
    });
  }
  /** Lista todos os planos ativos ordenados por preço. */
  async listPlans(): Promise<Array<{
    id: string;
    name: string;
    type: PlanType;
    price: number;
    description: string | null;
    features: Array<{ featureKey: string; limit: number | null }>;
  }>> {
    const plans = await prisma.plan.findMany({
      where: { isActive: true },
      include: { features: true },
      orderBy: { price: 'asc' },
    });

    return plans.map(p => ({
      id: p.id,
      name: p.name,
      type: p.type,
      price: Number(p.price),
      description: p.description,
      features: p.features.map(f => ({ featureKey: f.featureKey, limit: f.limit })),
    }));
  }

  /** Invalida cache Redis. Chamar após toda mutação de subscription ou família. */
  async invalidateCache(userId: string): Promise<void> {
    await redis.del(cacheKey(userId));
  }

  /** Retorna info completa do plano efetivo do usuário. */
  async getSubscriptionInfo(userId: string): Promise<SubscriptionInfo> {
    const cached = await redis.get(cacheKey(userId));
    if (cached) {
      const info = JSON.parse(cached) as SubscriptionInfo;
      // Verificar se trial expirou desde o cache
      if (
        info.status === SubscriptionStatus.TRIAL &&
        info.trialEndsAt &&
        new Date(info.trialEndsAt) < new Date()
      ) {
        await this.invalidateCache(userId);
        return this._fetchFromDb(userId);
      }
      return info;
    }
    return this._fetchFromDb(userId);
  }

  /**
   * Verifica acesso booleano a uma feature.
   * Retorna true se a feature existe no plano efetivo do usuário (com qualquer limit).
   */
  async hasFeatureAccess(userId: string, featureKey: FeatureKey): Promise<boolean> {
    const info = await this.getSubscriptionInfo(userId);
    return info.features.some((f) => f.featureKey === featureKey);
  }

  /**
   * Retorna o limite numérico de uma feature quantitativa.
   * - null → ilimitado
   * - number → máximo
   * - undefined → feature não está no plano (bloqueado)
   */
  async getFeatureLimit(userId: string, featureKey: FeatureKey): Promise<number | null | undefined> {
    const info = await this.getSubscriptionInfo(userId);
    const feature = info.features.find((f) => f.featureKey === featureKey);
    return feature?.limit; // undefined se não encontrado
  }

  /**
   * Ativa o trial de 7 dias do plano PRO.
   * Falha se o usuário já usou o trial antes.
   */
  async activateTrial(
    userId: string
  ): Promise<{ success: true; trialEndsAt: Date } | { success: false; reason: string }> {
    const subscription = await prisma.userSubscription.findUnique({ where: { userId } });

    if (!subscription) return { success: false, reason: 'Assinatura não encontrada.' };
    if (subscription.hadTrial) {
      return { success: false, reason: 'O período de trial já foi utilizado.' };
    }

    const proPlan = await prisma.plan.findUnique({ where: { type: PlanType.PRO } });
    if (!proPlan?.isActive) return { success: false, reason: 'Plano Pro não disponível.' };

    const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.userSubscription.update({
      where: { userId },
      data: {
        planId: proPlan.id,
        status: SubscriptionStatus.TRIAL,
        trialEndsAt,
        hadTrial: true,
      },
    });
    await this.syncUserSubscription(userId);

    await this.invalidateCache(userId);
    return { success: true, trialEndsAt };
  }

  /**
   * Convida um usuário por email para o grupo familiar.
   * Requer que o dono tenha plano FAMILY e não ultrapasse o limite de membros.
   */
  async inviteFamilyMember(
    ownerId: string,
    inviteeEmail: string
  ): Promise<{ success: true; memberId: string } | { success: false; reason: string }> {
    const ownerInfo = await this.getSubscriptionInfo(ownerId);
    if (ownerInfo.planType !== PlanType.FAMILY) {
      return { success: false, reason: 'É necessário o plano Família para convidar membros.' };
    }

    const invitee = await prisma.user.findUnique({
      where: { email: inviteeEmail, deletedAt: null },
    });
    if (!invitee) return { success: false, reason: 'Usuário não encontrado.' };
    if (invitee.id === ownerId) {
      return { success: false, reason: 'Você não pode se convidar.' };
    }

    // Criar ou obter grupo familiar
    let familyGroup = await prisma.familyGroup.findUnique({ where: { ownerId } });
    if (!familyGroup) {
      familyGroup = await prisma.familyGroup.create({ data: { ownerId, maxMembers: 4 } });
      await this.syncFamilyGroup(ownerId);
    }

    // Verificar limite (não conta REMOVED)
    const activeOrPending = await prisma.familyMember.count({
      where: {
        familyGroupId: familyGroup.id,
        status: { in: [FamilyMemberStatus.PENDING, FamilyMemberStatus.ACTIVE] },
      },
    });
    if (activeOrPending >= familyGroup.maxMembers - 1) {
      return {
        success: false,
        reason: `Limite de ${familyGroup.maxMembers} membros atingido.`,
      };
    }

    // Verificar se já é membro em algum grupo
    const existing = await prisma.familyMember.findUnique({ where: { userId: invitee.id } });
    if (existing && existing.familyGroupId === familyGroup.id) {
      return { success: false, reason: 'Usuário já está no seu grupo familiar.' };
    }
    if (existing && existing.status !== FamilyMemberStatus.REMOVED) {
      return { success: false, reason: 'Usuário já pertence a outro grupo familiar.' };
    }

    const member = await prisma.familyMember.create({
      data: {
        familyGroupId: familyGroup.id,
        userId: invitee.id,
        status: FamilyMemberStatus.PENDING,
      },
    });
    await this.syncFamilyMember(member.id);

    return { success: true, memberId: member.id };
  }

  /**
   * Aceita um convite de membership familiar.
   */
  async acceptFamilyInvite(
    userId: string,
    memberId: string
  ): Promise<{ success: true } | { success: false; reason: string }> {
    const member = await prisma.familyMember.findFirst({
      where: { id: memberId, userId, status: FamilyMemberStatus.PENDING },
    });
    if (!member) {
      return { success: false, reason: 'Convite não encontrado ou já processado.' };
    }

    await prisma.familyMember.update({
      where: { id: memberId },
      data: { status: FamilyMemberStatus.ACTIVE, joinedAt: new Date() },
    });
    await this.syncFamilyMember(memberId);

    await this.invalidateCache(userId);
    return { success: true };
  }

  /**
   * Remove um membro do grupo familiar (apenas o dono pode remover).
   */
  async removeFamilyMember(
    ownerId: string,
    memberId: string
  ): Promise<{ success: true } | { success: false; reason: string }> {
    const familyGroup = await prisma.familyGroup.findUnique({ where: { ownerId } });
    if (!familyGroup) return { success: false, reason: 'Grupo familiar não encontrado.' };

    const member = await prisma.familyMember.findFirst({
      where: { id: memberId, familyGroupId: familyGroup.id },
    });
    if (!member) return { success: false, reason: 'Membro não encontrado no seu grupo.' };

    await prisma.familyMember.update({
      where: { id: memberId },
      data: { status: FamilyMemberStatus.REMOVED },
    });
    await this.syncFamilyMember(memberId);

    await this.invalidateCache(member.userId);
    return { success: true };
  }

  // ─── Privado ────────────────────────────────────────────────────────────────

  private async _fetchFromDb(userId: string): Promise<SubscriptionInfo> {
    const subscription = await prisma.userSubscription.findUnique({
      where: { userId },
      include: { plan: { include: { features: true } } },
    });

    if (!subscription) return this._buildFallbackFreeInfo();

    // Tratamento lazy de trial expirado
    if (
      subscription.status === SubscriptionStatus.TRIAL &&
      subscription.trialEndsAt &&
      subscription.trialEndsAt < new Date()
    ) {
      const freePlan = await prisma.plan.findUniqueOrThrow({
        where: { type: PlanType.FREE },
        include: { features: true },
      });
      await prisma.userSubscription.update({
        where: { userId },
        data: { planId: freePlan.id, status: SubscriptionStatus.ACTIVE },
      });
      await this.syncUserSubscription(userId);
      subscription.plan = freePlan;
      subscription.status = SubscriptionStatus.ACTIVE;
    }

    let effectiveFeatures = subscription.plan.features;
    let isFamilyMember = false;
    let familyGroupId: string | null = null;
    let effectivePlanType = subscription.plan.type;

    // Membros FREE verificam se herdam features de grupo familiar
    if (subscription.plan.type === PlanType.FREE) {
      const membership = await prisma.familyMember.findUnique({
        where: { userId },
        include: {
          familyGroup: {
            include: {
              owner: {
                include: {
                  subscription: { include: { plan: { include: { features: true } } } },
                },
              },
            },
          },
        },
      });

      const ownerPlan = membership?.familyGroup.owner.subscription?.plan;
      if (
        membership?.status === FamilyMemberStatus.ACTIVE &&
        ownerPlan?.type === PlanType.FAMILY
      ) {
        // Membro herda todas as features MENOS family_members (só o dono gerencia)
        effectiveFeatures = ownerPlan.features.filter(
          (f) => f.featureKey !== 'family_members'
        );
        isFamilyMember = true;
        familyGroupId = membership.familyGroupId;
        effectivePlanType = PlanType.FAMILY;
      }
    }

    const isFamilyOwner = !!(await prisma.familyGroup.findUnique({ where: { ownerId: userId } }));

    const daysLeftInTrial =
      subscription.status === SubscriptionStatus.TRIAL && subscription.trialEndsAt
        ? Math.max(
            0,
            Math.ceil((subscription.trialEndsAt.getTime() - Date.now()) / 86400000)
          )
        : null;

    const info: SubscriptionInfo = {
      planType: subscription.plan.type,
      effectivePlanType,
      planName: subscription.plan.name,
      status: subscription.status,
      features: effectiveFeatures.map((f) => ({
        featureKey: f.featureKey,
        limit: f.limit,
      })),
      hadTrial: subscription.hadTrial,
      trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
      daysLeftInTrial,
      isFamilyMember,
      familyGroupId,
      isFamilyOwner,
    };

    await redis.set(cacheKey(userId), JSON.stringify(info), 'EX', CACHE_TTL);
    return info;
  }

  /** Fallback defensivo para usuário sem subscription (não deveria acontecer em produção). */
  private _buildFallbackFreeInfo(): SubscriptionInfo {
    return {
      planType: PlanType.FREE,
      effectivePlanType: PlanType.FREE,
      planName: 'Gratuito',
      status: SubscriptionStatus.ACTIVE,
      features: [
        { featureKey: 'transactions_per_month', limit: 50 },
        { featureKey: 'budgets_active', limit: 3 },
      ],
      hadTrial: false,
      trialEndsAt: null,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
    };
  }
}

export const subscriptionService = new SubscriptionService();
