import {
  FamilyMemberStatus,
  PlanType,
  SubscriptionStatus,
  type FamilyGroup,
} from '@prisma/client';
import { getInternalUserByEmail, getInternalUsersByIds } from '../../lib/auth-service.client';
import { publishPlanUpdated } from '../../lib/events';
import { notifyUser } from '../../lib/notify-user';
import { evaluateCouponEligibility } from '../../lib/coupon-eligibility';
import type { FeatureKey } from '../../lib/feature-keys';
import { prisma } from '../../lib/prisma';
import { isUniqueConstraintError } from '../../lib/prisma-errors';
import { redis } from '../../lib/redis';
import { env } from '../../config/env';
import { createServiceLogger } from '../../lib/logger-instance';
import { getPaymentProvider } from '../../lib/payments/provider-factory';
import { SubscriptionNotFoundError } from '../../lib/payments/payment-provider.interface';

export interface PlanFeatureInfo {
  featureKey: string;
  limit: number | null;
}

export interface SubscriptionInfo {
  planType: PlanType;
  effectivePlanType: PlanType;
  planName: string;
  status: SubscriptionStatus;
  features: PlanFeatureInfo[];
  hadTrial: boolean;
  trialEndsAt: string | null;
  daysLeftInTrial: number | null;
  isFamilyMember: boolean;
  familyGroupId: string | null;
  isFamilyOwner: boolean;
  /** Fim do período já pago (ISO). Opcional: um snapshot antigo em cache não o traz. */
  currentPeriodEnd?: string | null;
  /** Cancelamento agendado: o acesso segue até `currentPeriodEnd` e a assinatura não renova. */
  cancelAtPeriodEnd?: boolean;
}

export type TrialPlanType = Extract<PlanType, 'PRO' | 'FAMILY'>;

export type ActivateTrialResult =
  | { success: true; trialEndsAt: Date; planName: string }
  | { success: false; reason: string };

export type UpdateCurrentPlanResult =
  | { userResponse: SubscriptionInfo }
  | { planNotFound: true }
  | { checkoutRequired: true }
  | { paidPlanUnavailable: true }
  | { providerCancelFailed: true };

/** Campos de vínculo com o gateway, limpos quando a assinatura deixa de ser cobrada. */
const PROVIDER_UNLINK = {
  provider: null,
  providerCustomerId: null,
  providerSubscriptionId: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
} as const;

/**
 * Rótulo fixo do plano no e-mail e nas mensagens de erro do trial. O `name` do plano é
 * editável no admin e pode ter decoração (o seed usa "Pro ✦"), o que quebraria o assunto
 * do e-mail.
 */
export const TRIAL_PLAN_LABEL: Record<TrialPlanType, string> = {
  [PlanType.PRO]: 'Pro',
  [PlanType.FAMILY]: 'Família',
};

const CACHE_TTL_SECONDS = 300;
const FAMILY_MAX_MEMBERS = 4;

const PLAN_RANK: Record<PlanType, number> = {
  [PlanType.FREE]: 0,
  [PlanType.PRO]: 1,
  [PlanType.FAMILY]: 1,
};

function cacheKey(userId: string): string {
  return `subscription:${userId}`;
}

function getDaysLeftInTrial(trialEndsAt: Date | null): number | null {
  if (!trialEndsAt) {
    return null;
  }

  return Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86_400_000));
}

function isExpiredTrial(subscription: { status: SubscriptionStatus; trialEndsAt: Date | null }): boolean {
  return subscription.status === SubscriptionStatus.TRIAL
    && subscription.trialEndsAt !== null
    && subscription.trialEndsAt < new Date();
}

function buildFreeFallback(overrides?: Partial<SubscriptionInfo>): SubscriptionInfo {
  return {
    planType: PlanType.FREE,
    effectivePlanType: PlanType.FREE,
    planName: 'Gratuito',
    status: SubscriptionStatus.ACTIVE,
    features: [
      { featureKey: 'transactions_per_month', limit: 50 },
      { featureKey: 'budgets_active', limit: 3 },
      { featureKey: 'accounts_active', limit: 2 },
      { featureKey: 'goals_active', limit: 2 },
    ],
    hadTrial: false,
    trialEndsAt: null,
    daysLeftInTrial: null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    ...overrides,
  };
}

export class BillingService {
  async listPlans(): Promise<Array<{
    id: string;
    name: string;
    type: PlanType;
    price: number;
    description: string | null;
    summary: string | null;
    period: string;
    ctaLabel: string | null;
    popular: boolean;
    highlights: string[];
    marketingFeatures: Array<{ text: string; included: boolean }>;
    features: PlanFeatureInfo[];
  }>> {
    const plans = await prisma.plan.findMany({
      where: { isActive: true },
      include: { features: { include: { feature: true } } },
      orderBy: { price: 'asc' },
    });

    return plans.map((plan) => ({
      id: plan.id,
      name: plan.name,
      type: plan.type,
      price: Number(plan.price),
      description: plan.description,
      summary: plan.summary,
      period: plan.period,
      ctaLabel: plan.ctaLabel,
      popular: plan.popular,
      highlights: plan.highlights ?? [],
      marketingFeatures: (Array.isArray(plan.marketingFeatures) ? plan.marketingFeatures : []) as Array<{ text: string; included: boolean }>,
      features: plan.features.map((pf) => ({
        featureKey: pf.feature.key,
        limit: pf.limit,
      })),
    }));
  }

  async invalidateCache(userId: string): Promise<void> {
    await redis.del(cacheKey(userId));
  }

  async getSubscriptionInfo(userId: string): Promise<SubscriptionInfo> {
    const cached = await redis.get(cacheKey(userId));

    if (cached) {
      const info = JSON.parse(cached) as SubscriptionInfo;
      const expiredTrial = info.status === SubscriptionStatus.TRIAL
        && info.trialEndsAt
        && new Date(info.trialEndsAt) < new Date();

      if (!expiredTrial) {
        return info;
      }

      await this.invalidateCache(userId);
    }

    return this.fetchFromDb(userId);
  }

  async hasFeatureAccess(userId: string, featureKey: FeatureKey): Promise<boolean> {
    const info = await this.getSubscriptionInfo(userId);
    return info.features.some((feature) => feature.featureKey === featureKey);
  }

  async getFeatureLimit(userId: string, featureKey: FeatureKey): Promise<number | null | undefined> {
    const info = await this.getSubscriptionInfo(userId);
    const feature = info.features.find((entry) => entry.featureKey === featureKey);
    return feature?.limit;
  }

  /**
   * O cadastro (auth-service) não cria a assinatura no billing: a linha nasce aqui, no
   * plano FREE, na primeira ação que precisa dela (trial, cupom). `update: {}` preserva uma
   * linha que já exista. Sem o plano FREE semeado não há o que criar, e o chamador segue
   * para o próprio 404.
   */
  async ensureSubscription(userId: string): Promise<void> {
    const freePlan = await prisma.plan.findUnique({
      where: { type: PlanType.FREE },
      select: { id: true },
    });

    if (!freePlan) {
      return;
    }

    try {
      await prisma.userSubscription.upsert({
        where: { userId },
        create: {
          userId,
          planId: freePlan.id,
          status: SubscriptionStatus.ACTIVE,
          trialEndsAt: null,
          hadTrial: false,
        },
        update: {},
      });
    } catch (err) {
      // Dois pedidos do mesmo usuário novo podem disputar a criação: quem perde encontra a
      // linha criada pelo outro, que é justamente o que precisava.
      if (!isUniqueConstraintError(err)) {
        throw err;
      }
    }
  }

  /**
   * Grupo familiar do dono, criado na primeira vez que o plano FAMILY precisa dele (troca
   * de plano, checkout pago, trial ou convite). Regra única para os três caminhos.
   */
  async ensureFamilyGroup(ownerId: string): Promise<FamilyGroup> {
    return prisma.familyGroup.upsert({
      where: { ownerId },
      create: { ownerId, maxMembers: FAMILY_MAX_MEMBERS },
      update: { maxMembers: FAMILY_MAX_MEMBERS },
    });
  }

  async activateTrial(
    userId: string,
    planType: TrialPlanType = PlanType.PRO,
  ): Promise<ActivateTrialResult> {
    await this.ensureSubscription(userId);

    const subscription = await prisma.userSubscription.findUnique({
      where: { userId },
      include: { plan: { select: { type: true } } },
    });

    if (!subscription) {
      return { success: false, reason: 'Assinatura não encontrada.' };
    }

    // Um único trial por usuário, de qualquer plano.
    if (subscription.hadTrial) {
      return { success: false, reason: 'O período de trial já foi utilizado.' };
    }

    // Quem já paga — vinculado ao gateway, ou já num plano pago por outro caminho (ex.: cupom,
    // concessão manual) — não pode "resetar" para trial: ao expirar em 7 dias, o acesso cai
    // para FREE mas o gateway continua cobrando o plano anterior (I1).
    if (subscription.providerSubscriptionId || subscription.plan.type !== PlanType.FREE) {
      return { success: false, reason: 'Você já tem um plano pago ativo.' };
    }

    // Membro ativo de outro grupo não pode virar dono de um grupo Família pelo trial: ele
    // não consegue convidar ninguém para o grupo novo enquanto estiver preso no outro (mesma
    // regra de `inviteFamilyMember`), então o trial ficaria consumido à toa.
    if (planType === PlanType.FAMILY) {
      const membership = await prisma.familyMember.findUnique({ where: { userId } });

      if (membership?.status === FamilyMemberStatus.ACTIVE) {
        return {
          success: false,
          reason: 'Saia do grupo familiar do qual você participa antes de ativar o trial Família.',
        };
      }
    }

    const planLabel = TRIAL_PLAN_LABEL[planType];
    const plan = await prisma.plan.findUnique({ where: { type: planType } });

    if (!plan?.isActive) {
      return { success: false, reason: `Plano ${planLabel} não disponível.` };
    }

    const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    // Claim atômico: fecha a corrida de dois pedidos concorrentes do mesmo usuário. Só quem
    // encontra hadTrial=false no momento do UPDATE consegue ativar; o outro cai no `count === 0`.
    const { count } = await prisma.userSubscription.updateMany({
      where: { userId, hadTrial: false },
      data: {
        planId: plan.id,
        status: SubscriptionStatus.TRIAL,
        trialEndsAt,
        hadTrial: true,
      },
    });

    if (count === 0) {
      return { success: false, reason: 'O período de trial já foi utilizado.' };
    }

    if (planType === PlanType.FAMILY) {
      await this.ensureFamilyGroup(userId);
    }

    await this.notifyOwnerAndFamily(userId);

    await notifyUser(userId, {
      templateKey: 'trial-started',
      templateData: { trialEndsAt: trialEndsAt.toISOString(), planName: planLabel },
      subject: `Seu trial ${planLabel} de 7 dias começou`,
      fallbackBody: `Seu trial do plano ${planLabel} comeca agora e termina em ${trialEndsAt.toISOString()}.`,
      idempotencyKey: `trial-started:${userId}`,
    });

    return { success: true, trialEndsAt, planName: plan.name };
  }

  async updateCurrentPlan(userId: string, planType: PlanType): Promise<UpdateCurrentPlanResult> {
    // Com billing real ligado, planos pagos só podem ser ativados via checkout no gateway
    // (POST /subscriptions/checkout). Esta rota legada continua valendo para voltar ao FREE:
    // se a assinatura estiver ligada ao gateway, ela é cancelada lá na hora (o acesso também
    // cai na hora) antes do downgrade local. Se o gateway falhar (rede, timeout, 5xx), nada
    // muda aqui, para não deixar o usuário cobrado e sem acesso. Um 404 do gateway (já
    // cancelada fora do app) é tratado como já cancelada e o downgrade segue normalmente.
    if (env.PAYMENTS_ENABLED && planType !== PlanType.FREE) {
      return { checkoutRequired: true };
    }

    // Sem pagamentos, a troca direta para plano pago é só modo demonstração (BIL-01). Em
    // produção ela fica desligada: não há checkout a indicar (POST /subscriptions/checkout
    // devolve 409 sem pagamentos), então a resposta é uma recusa clara, não checkoutRequired.
    if (!env.PAYMENTS_ENABLED && !env.ALLOW_DEMO_PLAN_CHANGE && planType !== PlanType.FREE) {
      return { paidPlanUnavailable: true };
    }

    const [plan, existingSubscription] = await Promise.all([
      prisma.plan.findUnique({
        where: { type: planType },
        select: { id: true, type: true, isActive: true, name: true },
      }),
      prisma.userSubscription.findUnique({
        where: { userId },
        select: {
          hadTrial: true,
          status: true,
          providerSubscriptionId: true,
          plan: { select: { type: true, name: true } },
        },
      }),
    ]);

    if (!plan || !plan.isActive) {
      return { planNotFound: true };
    }

    const providerSubscriptionId = plan.type === PlanType.FREE
      ? existingSubscription?.providerSubscriptionId ?? null
      : null;

    if (providerSubscriptionId) {
      try {
        await getPaymentProvider().cancelSubscription(providerSubscriptionId, false);
      } catch (err) {
        if (!(err instanceof SubscriptionNotFoundError)) {
          createServiceLogger('BillingService').error({ err }, 'Cancelamento no gateway falhou; downgrade para FREE abortado');
          return { providerCancelFailed: true };
        }
      }
    }

    const hadTrial = Boolean(
      existingSubscription?.hadTrial || existingSubscription?.status === SubscriptionStatus.TRIAL,
    );

    await prisma.userSubscription.upsert({
      where: { userId },
      create: {
        userId,
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
      },
      update: {
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
        ...(providerSubscriptionId ? PROVIDER_UNLINK : {}),
      },
    });

    if (plan.type === PlanType.FAMILY) {
      await this.ensureFamilyGroup(userId);
    }

    await this.notifyOwnerAndFamily(userId);

    if (existingSubscription?.plan && existingSubscription.plan.type !== plan.type) {
      await notifyUser(userId, {
        templateKey: 'plan-changed',
        templateData: {
          previousPlanName: existingSubscription.plan.name,
          newPlanName: plan.name,
          effectiveDate: new Date().toISOString(),
          direction: PLAN_RANK[plan.type] >= PLAN_RANK[existingSubscription.plan.type] ? 'upgrade' : 'downgrade',
        },
        subject: `Seu plano FinWise foi atualizado para ${plan.name}`,
        fallbackBody: `Seu plano mudou de ${existingSubscription.plan.name} para ${plan.name}.`,
        idempotencyKey: `plan-changed:${userId}:${plan.type}:${new Date().toISOString().slice(0, 16)}`,
      });
    }

    return { userResponse: await this.getSubscriptionInfo(userId) };
  }

  async inviteFamilyMember(
    ownerId: string,
    inviteeEmail: string,
  ): Promise<{ success: true; memberId: string } | { success: false; reason: string }> {
    const ownerInfo = await this.getSubscriptionInfo(ownerId);

    if (ownerInfo.planType !== PlanType.FAMILY) {
      return { success: false, reason: 'É necessário o plano Família para convidar membros.' };
    }

    const invitee = await getInternalUserByEmail(inviteeEmail.trim());

    if (!invitee || invitee.deletedAt) {
      return { success: false, reason: 'Usuário não encontrado.' };
    }

    if (invitee.id === ownerId) {
      return { success: false, reason: 'Você não pode se convidar.' };
    }

    const inviterMembership = await prisma.familyMember.findUnique({ where: { userId: ownerId } });

    if (inviterMembership?.status === FamilyMemberStatus.ACTIVE) {
      return { success: false, reason: 'Saia do grupo familiar do qual você participa antes de convidar pessoas.' };
    }

    if (await this.ownsFamilyGroupWithMembers(invitee.id)) {
      return { success: false, reason: 'Esta pessoa já é dona de outro grupo familiar.' };
    }

    const familyGroup = await this.ensureFamilyGroup(ownerId);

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

    const existing = await prisma.familyMember.findUnique({ where: { userId: invitee.id } });

    if (existing && existing.familyGroupId === familyGroup.id && existing.status !== FamilyMemberStatus.REMOVED) {
      return { success: false, reason: 'Usuário já está no seu grupo familiar.' };
    }

    if (existing && existing.familyGroupId !== familyGroup.id && existing.status !== FamilyMemberStatus.REMOVED) {
      return { success: false, reason: 'Usuário já pertence a outro grupo familiar.' };
    }

    const member = existing
      ? await prisma.familyMember.update({
          where: { id: existing.id },
          data: {
            familyGroupId: familyGroup.id,
            status: FamilyMemberStatus.PENDING,
            invitedAt: new Date(),
            joinedAt: null,
          },
        })
      : await prisma.familyMember.create({
          data: {
            familyGroupId: familyGroup.id,
            userId: invitee.id,
            status: FamilyMemberStatus.PENDING,
          },
        });

    await this.notifyFamilyInvite(ownerId, invitee.id, member.id, member.invitedAt);

    return { success: true, memberId: member.id };
  }

  private async notifyFamilyInvite(
    ownerId: string,
    inviteeId: string,
    memberId: string,
    invitedAt: Date,
  ): Promise<void> {
    const [owner] = await getInternalUsersByIds([ownerId]).catch(() => []);
    const ownerName = owner?.displayName ?? owner?.email ?? 'Um usuário do FinWise';

    await notifyUser(inviteeId, {
      templateKey: 'family-invite',
      templateData: { ownerName },
      subject: 'Você foi convidado para um grupo familiar no FinWise',
      fallbackBody: `${ownerName} convidou você para o grupo familiar no FinWise. Acesse Configurações > Família para responder.`,
      idempotencyKey: `family-invite:${memberId}:${invitedAt.toISOString()}`,
    });
  }

  async acceptFamilyInvite(
    userId: string,
    memberId: string,
  ): Promise<{ success: true } | { success: false; reason: string }> {
    const member = await prisma.familyMember.findFirst({
      where: { id: memberId, userId, status: FamilyMemberStatus.PENDING },
    });

    if (!member) {
      return { success: false, reason: 'Convite não encontrado ou já processado.' };
    }

    if (await this.ownsFamilyGroupWithMembers(userId)) {
      return {
        success: false,
        reason: 'Você é dono de um grupo familiar com membros. Remova-os antes de entrar em outro grupo.',
      };
    }

    await prisma.familyMember.update({
      where: { id: memberId },
      data: {
        status: FamilyMemberStatus.ACTIVE,
        joinedAt: new Date(),
      },
    });

    await this.notifyFamilyGroup(member.familyGroupId, [userId]);
    return { success: true };
  }

  async removeFamilyMember(
    ownerId: string,
    memberId: string,
  ): Promise<{ success: true } | { success: false; reason: string }> {
    const familyGroup = await prisma.familyGroup.findUnique({ where: { ownerId } });

    if (!familyGroup) {
      return { success: false, reason: 'Grupo familiar não encontrado.' };
    }

    const member = await prisma.familyMember.findFirst({
      where: { id: memberId, familyGroupId: familyGroup.id },
    });

    if (!member) {
      return { success: false, reason: 'Membro não encontrado no seu grupo.' };
    }

    await prisma.familyMember.update({
      where: { id: memberId },
      data: { status: FamilyMemberStatus.REMOVED },
    });

    await this.notifyOwnerAndFamily(ownerId, { extraUserIds: [member.userId] });
    return { success: true };
  }

  async applyCoupon(
    userId: string,
    couponCode: string,
  ): Promise<
    | { success: true; couponCode: string; promotionName: string; discountAmount: number }
    | { success: false; reason: string; statusCode: number }
  > {
    // Com billing real o cupom vale no checkout (desconto na cobranca). Esta rota legada so gastava o
    // cupom sem dar desconto e deixava contas gratuitas esgotarem cupons publicos (BIL-06).
    if (env.PAYMENTS_ENABLED) {
      return {
        success: false,
        reason: 'Com pagamentos habilitados, o cupom é aplicado no checkout.',
        statusCode: 409,
      };
    }

    const normalizedCode = couponCode.trim().toUpperCase();

    await this.ensureSubscription(userId);

    try {
      return await this.redeemCoupon(userId, normalizedCode);
    } catch (err) {
      // AUTH-08: dois resgates simultaneos passam pela checagem de "ja usado"; o segundo bate na
      // unicidade (couponId, userId) e deve receber a mesma resposta do resgate sequencial. A
      // transacao ja foi desfeita, entao o contador do cupom nao foi incrementado.
      if (isUniqueConstraintError(err)) {
        return {
          success: false,
          reason: 'Este cupom já foi utilizado por este usuário.',
          statusCode: 422,
        };
      }
      throw err;
    }
  }

  private redeemCoupon(userId: string, normalizedCode: string) {
    return prisma.$transaction(async (tx) => {
      const [subscription, coupon] = await Promise.all([
        tx.userSubscription.findUnique({
          where: { userId },
          include: { plan: true },
        }),
        tx.coupon.findUnique({
          where: { code: normalizedCode },
          include: { promotion: true },
        }),
      ]);

      if (!subscription) {
        return { success: false, reason: 'Assinatura não encontrada.', statusCode: 404 } as const;
      }

      if (!coupon || coupon.isRevoked) {
        return { success: false, reason: 'Cupom inválido ou revogado.', statusCode: 404 } as const;
      }

      const alreadyRedeemed = await tx.couponRedemption.findUnique({
        where: { couponId_userId: { couponId: coupon.id, userId } },
      });

      const eligibility = evaluateCouponEligibility(coupon, Boolean(alreadyRedeemed), {
        userId,
        planId: subscription.planId,
        planPrice: Number(subscription.plan.price),
      });

      if (!eligibility.success) {
        return eligibility;
      }

      const { discountAmount } = eligibility;

      await tx.couponRedemption.create({
        data: {
          couponId: coupon.id,
          userId,
          subscriptionId: subscription.id,
          discountAmount,
        },
      });

      await Promise.all([
        tx.coupon.update({
          where: { id: coupon.id },
          data: { currentUses: { increment: 1 } },
        }),
        tx.promotion.update({
          where: { id: coupon.promotionId },
          data: { currentRedemptions: { increment: 1 } },
        }),
      ]);

      return {
        success: true,
        couponCode: coupon.code,
        promotionName: coupon.promotion.name,
        discountAmount,
      } as const;
    });
  }

  private async fetchFromDb(userId: string): Promise<SubscriptionInfo> {
    const subscription = await prisma.userSubscription.findUnique({
      where: { userId },
      include: {
        plan: {
          include: {
            features: { include: { feature: true } },
          },
        },
      },
    });

    if (!subscription) {
      return this.cacheAndReturn(userId, await this.applyFamilyAccess(userId, buildFreeFallback()));
    }

    if (isExpiredTrial(subscription)) {
      const freePlan = await prisma.plan.findUnique({ where: { type: PlanType.FREE } });

      if (freePlan) {
        await prisma.userSubscription.update({
          where: { userId },
          data: {
            planId: freePlan.id,
            status: SubscriptionStatus.ACTIVE,
          },
        });
      }

      const downgraded = await this.cacheAndReturn(
        userId,
        await this.applyFamilyAccess(
          userId,
          buildFreeFallback({
            hadTrial: subscription.hadTrial,
            // O teste termina "em silêncio" (o downgrade é aplicado na leitura): guardar o fim é o que
            // deixa o app dizer "seu teste terminou em X".
            trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
          }),
        ),
      );

      if (freePlan) {
        await this.propagateTrialExpiration(userId);
      }

      return downgraded;
    }

    const baseInfo: SubscriptionInfo = {
      planType: subscription.plan.type,
      effectivePlanType: subscription.plan.type,
      planName: subscription.plan.name,
      status: subscription.status,
      features: subscription.plan.features.map((pf) => ({
        featureKey: pf.feature.key,
        limit: pf.limit,
      })),
      hadTrial: subscription.hadTrial,
      trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
      daysLeftInTrial: subscription.status === SubscriptionStatus.TRIAL
        ? getDaysLeftInTrial(subscription.trialEndsAt)
        : null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
      currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd ?? false,
    };

    const info = subscription.plan.type === PlanType.FREE
      ? await this.applyFamilyAccess(userId, baseInfo)
      : {
          ...baseInfo,
          isFamilyOwner: Boolean(await prisma.familyGroup.findUnique({
            where: { ownerId: userId },
            select: { id: true },
          })),
        };

    return this.cacheAndReturn(userId, info);
  }

  private async applyFamilyAccess(userId: string, baseInfo: SubscriptionInfo): Promise<SubscriptionInfo> {
    const [membership, ownedGroup] = await Promise.all([
      prisma.familyMember.findUnique({
        where: { userId },
        include: { familyGroup: true },
      }),
      prisma.familyGroup.findUnique({
        where: { ownerId: userId },
        select: { id: true },
      }),
    ]);

    const ownerSubscription = membership
      ? await prisma.userSubscription.findUnique({
          where: { userId: membership.familyGroup.ownerId },
          include: { plan: { include: { features: { include: { feature: true } } } } },
        })
      : null;

    // Dono em trial Família vencido ainda tem o plano FAMILY no banco até alguém ler a
    // assinatura dele (o downgrade é preguiçoso); os membros não podem herdar nesse meio tempo.
    const inheritedFamilyPlan = membership?.status === FamilyMemberStatus.ACTIVE
      && ownerSubscription?.plan.type === PlanType.FAMILY
      && !isExpiredTrial(ownerSubscription);

    if (!inheritedFamilyPlan || !membership || !ownerSubscription) {
      return {
        ...baseInfo,
        isFamilyOwner: Boolean(ownedGroup),
      };
    }

    return {
      ...baseInfo,
      effectivePlanType: PlanType.FAMILY,
      features: ownerSubscription.plan.features
        .filter((pf) => pf.feature.key !== 'family_members')
        .map((pf) => ({
          featureKey: pf.feature.key,
          limit: pf.limit,
        })),
      isFamilyMember: true,
      familyGroupId: membership.familyGroupId,
      isFamilyOwner: Boolean(ownedGroup),
    };
  }

  /**
   * O downgrade por fim de trial acontece "preguicosamente" na leitura: avisa os demais
   * servicos (features em cache) e os membros do grupo do usuario. O proprio dono recebe
   * so o evento — recalcular a assinatura dele aqui reentraria nesta mesma leitura.
   */
  private async propagateTrialExpiration(userId: string): Promise<void> {
    await publishPlanUpdated({ userId, newPlanType: PlanType.FREE });
    const members = (await this.getImpactedUsersForOwner(userId)).filter((memberId) => memberId !== userId);
    await this.notifyImpactedUsers(members);
  }

  private async cacheAndReturn(userId: string, info: SubscriptionInfo): Promise<SubscriptionInfo> {
    await redis.set(cacheKey(userId), JSON.stringify(info), 'EX', CACHE_TTL_SECONDS);
    return info;
  }

  /**
   * Invalida o cache e republica o plano de todos os integrantes ativos de um grupo
   * (dono + membros ACTIVE) mais os usuarios extras informados. Os consumidores do
   * evento `billing.plan_updated` tambem invalidam o cache de composicao familiar,
   * entao toda mudanca de membership precisa passar por aqui.
   */
  async notifyFamilyGroup(familyGroupId: string, extraUserIds: string[] = []): Promise<void> {
    const group = await prisma.familyGroup.findUnique({
      where: { id: familyGroupId },
      select: { ownerId: true },
    });

    if (group) {
      await this.notifyOwnerAndFamily(group.ownerId, { extraUserIds });
      return;
    }

    await this.notifyImpactedUsers(extraUserIds);
  }

  /** Dono de um grupo com membros ativos ou convites pendentes: nao pode entrar em outro grupo. */
  private async ownsFamilyGroupWithMembers(userId: string): Promise<boolean> {
    const count = await prisma.familyMember.count({
      where: {
        familyGroup: { ownerId: userId },
        status: { in: [FamilyMemberStatus.PENDING, FamilyMemberStatus.ACTIVE] },
      },
    });

    return count > 0;
  }

  async getImpactedUsersForOwner(ownerId: string): Promise<string[]> {
    const group = await prisma.familyGroup.findUnique({
      where: { ownerId },
      include: {
        members: {
          where: { status: FamilyMemberStatus.ACTIVE },
          select: { userId: true },
        },
      },
    });

    if (!group) {
      return [ownerId];
    }

    return [ownerId, ...group.members.map((member) => member.userId)];
  }

  async notifyImpactedUsers(userIds: string[], source?: string): Promise<void> {
    for (const userId of [...new Set(userIds)]) {
      await this.invalidateCache(userId);
      const info = await this.getSubscriptionInfo(userId);
      await publishPlanUpdated({
        userId,
        newPlanType: info.effectivePlanType,
        ...(source ? { source } : {}),
      });
    }
  }

  /**
   * Regra unica de propagacao: toda mudanca no plano do dono ou na composicao do grupo
   * republica `billing.plan_updated` para o dono, os membros ativos e os usuarios extras
   * (ex.: quem acabou de sair). Os consumidores invalidam features e composicao familiar.
   */
  async notifyOwnerAndFamily(
    ownerId: string,
    options: { extraUserIds?: string[]; source?: string } = {},
  ): Promise<void> {
    const groupUsers = await this.getImpactedUsersForOwner(ownerId);
    await this.notifyImpactedUsers([...(options.extraUserIds ?? []), ...groupUsers], options.source);
  }
}

export const billingService = new BillingService();
