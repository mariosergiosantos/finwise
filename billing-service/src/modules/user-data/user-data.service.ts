import { FamilyMemberStatus } from '@prisma/client';
import { SubscriptionNotFoundError } from '../../lib/payments/payment-provider.interface';
import { getPaymentProvider } from '../../lib/payments/provider-factory';
import { prisma } from '../../lib/prisma';
import { billingService } from '../billing/billing.service';

/**
 * Dados do usuario neste servico, para a portabilidade e a eliminacao da LGPD (art. 18, V e VI).
 * Chamado so pelo auth-service.
 *
 * Retencao: faturas (`invoices`) e eventos do gateway (`payment_events`) NAO sao apagados.
 * Sao registros de cobranca que a empresa precisa guardar por obrigacao legal/fiscal (LGPD, art.
 * 16, I), e as faturas so carregam o id do usuario, sem nome nem e-mail. Eles entram na
 * exportacao, mas ficam fora da eliminacao. O prazo e a base legal devem ser confirmados com o
 * juridico e declarados na Politica de Privacidade.
 */
export class UserDataService {
  async export(userId: string) {
    const [subscription, checkoutSessions, invoices, couponRedemptions, membership, ownedGroup] = await Promise.all([
      prisma.userSubscription.findUnique({ where: { userId }, include: { plan: { select: { type: true, name: true } } } }),
      prisma.checkoutSession.findMany({ where: { userId } }),
      prisma.invoice.findMany({ where: { userId } }),
      prisma.couponRedemption.findMany({ where: { userId }, include: { coupon: { select: { code: true } } } }),
      prisma.familyMember.findUnique({ where: { userId } }),
      prisma.familyGroup.findUnique({ where: { ownerId: userId }, include: { members: { select: { status: true, invitedAt: true, joinedAt: true } } } }),
    ]);

    return {
      subscription,
      checkoutSessions,
      invoices,
      couponRedemptions,
      familyMembership: membership,
      // Dos convidados so o estado do convite: o id deles e dado de outra pessoa.
      ownedFamilyGroup: ownedGroup,
    };
  }

  /**
   * Cancela a cobranca recorrente agora (sem esperar o fim do periodo: a conta foi excluida).
   * Idempotente: sem assinatura no gateway, ou ja cancelada la, nao faz nada. Qualquer outra
   * falha sobe, para quem chamou tentar de novo em vez de seguir cobrando.
   */
  async cancelSubscription(userId: string): Promise<{ cancelled: boolean }> {
    const subscription = await prisma.userSubscription.findUnique({
      where: { userId },
      select: { providerSubscriptionId: true },
    });

    if (!subscription?.providerSubscriptionId) return { cancelled: false };

    try {
      await getPaymentProvider().cancelSubscription(subscription.providerSubscriptionId, false);
    } catch (error) {
      if (!(error instanceof SubscriptionNotFoundError)) throw error;
    }

    return { cancelled: true };
  }

  /**
   * Tira a pessoa do grupo familiar na hora, sem esperar o purge (AUTH-04): como membro, a
   * vaga e liberada; como dona, o grupo e desfeito (membros e convites viram REMOVED), e quem
   * perde o plano Familia e avisado por `billing.plan_updated`. Idempotente.
   */
  async leaveFamily(userId: string): Promise<{ leftGroup: boolean; dissolvedOwnGroup: boolean }> {
    const [membership, ownedGroup] = await Promise.all([
      prisma.familyMember.findUnique({ where: { userId } }),
      prisma.familyGroup.findUnique({ where: { ownerId: userId }, select: { id: true } }),
    ]);

    const leaving =
      membership && membership.status !== FamilyMemberStatus.REMOVED ? membership : null;

    // Dono + membros ativos, lidos antes: depois de REMOVED os membros somem da lista.
    const impacted = ownedGroup ? await billingService.getImpactedUsersForOwner(userId) : [];

    if (leaving) {
      await prisma.familyMember.update({ where: { id: leaving.id }, data: { status: FamilyMemberStatus.REMOVED } });
    }

    if (ownedGroup) {
      await prisma.familyMember.updateMany({
        where: {
          familyGroupId: ownedGroup.id,
          status: { in: [FamilyMemberStatus.PENDING, FamilyMemberStatus.ACTIVE] },
        },
        data: { status: FamilyMemberStatus.REMOVED },
      });
      await billingService.notifyImpactedUsers(impacted, 'account-deleted');
    }

    if (leaving) {
      await billingService.notifyFamilyGroup(leaving.familyGroupId, [userId]);
    }

    return { leftGroup: Boolean(leaving), dissolvedOwnGroup: Boolean(ownedGroup) };
  }

  async purge(userId: string): Promise<Record<string, number>> {
    // 1) A cobranca para ANTES de qualquer dado sumir: se o gateway falhar, nada e apagado.
    await this.cancelSubscription(userId);

    const ownedGroup = await prisma.familyGroup.findUnique({
      where: { ownerId: userId },
      select: { members: { select: { userId: true } } },
    });
    const exMembers = (ownedGroup?.members ?? []).map((member) => member.userId);

    const [couponRedemptions, checkoutSessions, memberships, groups, subscriptions] = await prisma.$transaction([
      prisma.couponRedemption.deleteMany({ where: { userId } }),
      prisma.checkoutSession.deleteMany({ where: { userId } }),
      prisma.familyMember.deleteMany({ where: { userId } }),
      // Os convites do grupo saem junto (onDelete: Cascade).
      prisma.familyGroup.deleteMany({ where: { ownerId: userId } }),
      prisma.userSubscription.deleteMany({ where: { userId } }),
    ]);

    // O plano em cache do usuario nao pode sobreviver a ele.
    await billingService.invalidateCache(userId);
    // Quem estava no grupo dele perde o plano Familia: os outros servicos precisam saber.
    await billingService.notifyImpactedUsers(exMembers, 'account-deleted');

    return {
      couponRedemptions: couponRedemptions.count,
      checkoutSessions: checkoutSessions.count,
      familyMemberships: memberships.count,
      familyGroups: groups.count,
      subscriptions: subscriptions.count,
    };
  }
}

export const userDataService = new UserDataService();
