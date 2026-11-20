import { FamilyMemberStatus, PlanType, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { notifyUser } from '../../lib/notify-user';
import { createServiceLogger } from '../../lib/logger-instance';
import { TRIAL_PLAN_LABEL, type TrialPlanType } from './billing.service';

/** Antecedência do aviso: dá tempo de assinar sem perder nenhum dia do que já está liberado. */
export const TRIAL_REMINDER_WINDOW_MS = 48 * 60 * 60 * 1000;

/** Por quanto tempo depois do fim o aviso ainda faz sentido: depois disso seria ruído. */
export const TRIAL_ENDED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const logger = createServiceLogger('TrialReminder');

function trialPlanLabel(planType: PlanType): string {
  return TRIAL_PLAN_LABEL[planType as TrialPlanType] ?? TRIAL_PLAN_LABEL[PlanType.PRO];
}

/**
 * Avisa por e-mail quem está com o teste grátis acabando (nas próximas 48h). O fim do teste é
 * aplicado de forma preguiçosa na leitura da assinatura, sem aviso nenhum: sem este lembrete a
 * pessoa só descobria quando as telas pagas voltavam a ficar trancadas.
 *
 * Cada assinatura é reivindicada com um `updateMany` condicionado a `trialEndingNotifiedAt`
 * nulo: com várias réplicas rodando o job, só uma envia.
 *
 * @returns quantos lembretes foram enviados nesta rodada.
 */
export async function sendTrialEndingReminders(now: Date = new Date()): Promise<number> {
  const windowEnd = new Date(now.getTime() + TRIAL_REMINDER_WINDOW_MS);

  const candidates = await prisma.userSubscription.findMany({
    where: {
      status: SubscriptionStatus.TRIAL,
      trialEndingNotifiedAt: null,
      trialEndsAt: { gt: now, lte: windowEnd },
    },
    select: { id: true, userId: true, trialEndsAt: true, plan: { select: { type: true } } },
  });

  let sent = 0;

  for (const subscription of candidates) {
    // O filtro da consulta já exige a data; a checagem só deixa isso explícito para o tipo.
    if (!subscription.trialEndsAt) continue;

    const { count } = await prisma.userSubscription.updateMany({
      where: { id: subscription.id, status: SubscriptionStatus.TRIAL, trialEndingNotifiedAt: null },
      data: { trialEndingNotifiedAt: now },
    });
    if (count === 0) continue;

    const trialEndsAt = subscription.trialEndsAt.toISOString();
    const planName = trialPlanLabel(subscription.plan.type);

    await notifyUser(subscription.userId, {
      templateKey: 'trial-ending',
      templateData: { trialEndsAt, planName },
      subject: `Seu teste grátis do ${planName} acaba em breve`,
      fallbackBody: `Seu teste do plano ${planName} termina em ${trialEndsAt}. Assine para manter os recursos.`,
      // A data entra na chave: um teste futuro (ex.: concedido pelo suporte) recebe o próprio aviso.
      idempotencyKey: `trial-ending:${subscription.userId}:${trialEndsAt}`,
    });
    sent += 1;
  }

  if (sent > 0) logger.info({ sent }, 'Lembretes de fim do teste grátis enviados');
  return sent;
}

/**
 * Avisa por e-mail quem teve o teste grátis terminado na última semana e está no Gratuito. O fim do
 * teste é aplicado em silêncio, na leitura da assinatura: sem este aviso a pessoa só descobria
 * quando as telas pagas voltavam a ficar trancadas.
 *
 * Quem assinou (plano pago ativo) não entra, e quem é membro ativo de uma família também não: herda
 * o plano dela, então "voltou ao Gratuito" seria falso. Mesma reivindicação por `updateMany` do
 * lembrete, para que várias réplicas não enviem duas vezes.
 *
 * @returns quantos avisos foram enviados nesta rodada.
 */
export async function sendTrialEndedNotices(now: Date = new Date()): Promise<number> {
  const candidates = await prisma.userSubscription.findMany({
    where: {
      hadTrial: true,
      trialEndedNotifiedAt: null,
      trialEndsAt: { gt: new Date(now.getTime() - TRIAL_ENDED_WINDOW_MS), lte: now },
      // TRIAL = venceu e ninguém abriu o app ainda (a leitura é que faz o downgrade); FREE = já rebaixado.
      OR: [{ status: SubscriptionStatus.TRIAL }, { plan: { type: PlanType.FREE } }],
    },
    select: { id: true, userId: true, trialEndsAt: true, plan: { select: { type: true } } },
  });
  if (candidates.length === 0) return 0;

  const familyMembers = await prisma.familyMember.findMany({
    where: { userId: { in: candidates.map((c) => c.userId) }, status: FamilyMemberStatus.ACTIVE },
    select: { userId: true },
  });
  const inFamily = new Set(familyMembers.map((m) => m.userId));

  let sent = 0;

  for (const subscription of candidates) {
    if (!subscription.trialEndsAt || inFamily.has(subscription.userId)) continue;

    const { count } = await prisma.userSubscription.updateMany({
      where: { id: subscription.id, trialEndedNotifiedAt: null },
      data: { trialEndedNotifiedAt: now },
    });
    if (count === 0) continue;

    const trialEndsAt = subscription.trialEndsAt.toISOString();
    const planName = trialPlanLabel(subscription.plan.type);

    await notifyUser(subscription.userId, {
      templateKey: 'trial-ended',
      templateData: { trialEndsAt, planName },
      subject: `Seu teste grátis do ${planName} terminou`,
      fallbackBody: `Seu teste do plano ${planName} terminou em ${trialEndsAt} e a conta voltou ao Gratuito. Assine para recuperar os recursos.`,
      idempotencyKey: `trial-ended:${subscription.userId}:${trialEndsAt}`,
    });
    sent += 1;
  }

  if (sent > 0) logger.info({ sent }, 'Avisos de teste terminado enviados');
  return sent;
}
