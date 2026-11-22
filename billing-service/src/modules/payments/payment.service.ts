import { PlanType, SubscriptionStatus } from '@prisma/client';
import { env } from '../../config/env';
import { getInternalUserById } from '../../lib/auth-service.client';
import { evaluateCouponEligibility } from '../../lib/coupon-eligibility';
import { createServiceLogger } from '../../lib/logger-instance';
import { notifyUser } from '../../lib/notify-user';
import { getPaymentProvider } from '../../lib/payments/provider-factory';
import { publishPlanUpdated } from '../../lib/events';
import { ReactivationNotSupportedError, SubscriptionNotFoundError, type PaymentWebhookEvent } from '../../lib/payments/payment-provider.interface';
import { prisma } from '../../lib/prisma';
import { isUniqueConstraintError } from '../../lib/prisma-errors';
import { billingService } from '../billing/billing.service';

const CHECKOUT_EXPIRATION_MS = 30 * 60 * 1000;
// Fallback quando o provider não informa o fim do período de cobrança (não deveria
// acontecer nos eventos que tratamos, mas evita deixar currentPeriodEnd em branco).
const DEFAULT_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
// Um evento que ficou em RECEIVED além deste prazo é de um processamento que morreu no meio (restart,
// queda do banco): o reenvio do provedor pode reassumi-lo. Antes disso, outra entrega ainda o processa.
const EVENT_PROCESSING_STALE_MS = 5 * 60 * 1000;

export interface BillingConfig {
  paymentsEnabled: boolean;
  provider: 'stripe' | 'mercadopago';
  /** Sem pagamentos, se a troca direta para plano pago (modo demonstração) está ligada (BIL-01). */
  demoPlanChange: boolean;
}

export interface InvoiceView {
  id: string;
  provider: string;
  amount: number;
  currency: string;
  status: string;
  paidAt: string | null;
  periodStart: string;
  periodEnd: string;
  hostedInvoiceUrl: string | null;
}

export type CreateCheckoutResult =
  | { success: true; checkoutUrl: string }
  | { success: false; statusCode: number; reason: string };

export type CancelSubscriptionResult =
  | { success: true; cancelAtPeriodEnd: boolean }
  | { success: false; statusCode: number; reason: string };

export type ReactivateSubscriptionResult = CancelSubscriptionResult;

/**
 * Assinatura que o gateway ainda cobra e que vai renovar: ativa ou em atraso, com id no gateway e sem
 * cancelamento agendado. Trial e FREE não têm id no gateway; uma já agendada para acabar no fim do
 * período não gera cobrança nova, então o usuário pode assinar de novo (BIL-03).
 */
function isRenewingPaidSubscription(
  subscription: { status: SubscriptionStatus; providerSubscriptionId: string | null; cancelAtPeriodEnd: boolean } | null | undefined,
): subscription is { status: SubscriptionStatus; providerSubscriptionId: string; cancelAtPeriodEnd: boolean } {
  return Boolean(
    subscription
    && subscription.providerSubscriptionId
    && !subscription.cancelAtPeriodEnd
    && (subscription.status === SubscriptionStatus.ACTIVE || subscription.status === SubscriptionStatus.PAST_DUE),
  );
}

class CouponExhaustedError extends Error {
  constructor() {
    super('Cupom esgotado');
  }
}

export class PaymentService {
  getConfig(): BillingConfig {
    return {
      paymentsEnabled: env.PAYMENTS_ENABLED,
      provider: env.PAYMENT_PROVIDER,
      demoPlanChange: env.ALLOW_DEMO_PLAN_CHANGE,
    };
  }

  async createCheckout(
    userId: string,
    planType: PlanType,
    couponCode?: string,
  ): Promise<CreateCheckoutResult> {
    if (!env.PAYMENTS_ENABLED) {
      return { success: false, statusCode: 409, reason: 'Pagamentos não estão habilitados neste ambiente.' };
    }

    if (planType === PlanType.FREE) {
      return { success: false, statusCode: 400, reason: 'O plano Gratuito não requer checkout.' };
    }

    const plan = await prisma.plan.findUnique({ where: { type: planType } });
    if (!plan || !plan.isActive) {
      return { success: false, statusCode: 404, reason: 'Plano não encontrado.' };
    }

    // Um segundo checkout para quem já paga criaria outra assinatura no gateway e a antiga seguiria cobrando
    // sem o banco saber dela (BIL-03). Trocar de plano pago é pelo fluxo de mudança de plano, não por checkout.
    const currentSubscription = await prisma.userSubscription.findUnique({
      where: { userId },
      select: { status: true, providerSubscriptionId: true, cancelAtPeriodEnd: true },
    });
    if (isRenewingPaidSubscription(currentSubscription)) {
      if (currentSubscription.status === SubscriptionStatus.PAST_DUE) {
        // Cobranca recusada: trocar de plano nao resolve; a pessoa precisa regularizar o pagamento.
        // O bloqueio fica (uma segunda assinatura cobraria em dobro).
        return {
          success: false,
          statusCode: 409,
          reason: 'A cobrança da sua assinatura foi recusada. Atualize a forma de pagamento e regularize a cobrança em Configurações > Plano antes de assinar de novo.',
        };
      }
      return {
        success: false,
        statusCode: 409,
        reason: 'Você já tem uma assinatura paga ativa. Para trocar de plano, use a mudança de plano em Configurações > Plano; para voltar ao Gratuito, cancele a assinatura atual.',
      };
    }

    const user = await getInternalUserById(userId);
    if (!user?.email) {
      return { success: false, statusCode: 404, reason: 'Usuário não encontrado.' };
    }

    let amount = Number(plan.price);
    let discountAmount: number | undefined;
    let normalizedCouponCode: string | undefined;

    if (couponCode) {
      const normalized = couponCode.trim().toUpperCase();
      const coupon = await prisma.coupon.findUnique({
        where: { code: normalized },
        include: { promotion: true },
      });
      const alreadyRedeemed = coupon
        ? await prisma.couponRedemption.findUnique({
            where: { couponId_userId: { couponId: coupon.id, userId } },
          })
        : null;

      const eligibility = evaluateCouponEligibility(coupon, Boolean(alreadyRedeemed), {
        userId,
        planId: plan.id,
        planPrice: amount,
      });

      if (!eligibility.success) {
        return { success: false, statusCode: eligibility.statusCode, reason: eligibility.reason };
      }

      // Os usos só são gastos quando o pagamento confirma; sem reservar, N contas abririam checkout com um
      // cupom de uso único e todas pagariam com desconto (BIL-06). Conta as sessões abertas de outras contas.
      if (coupon && coupon.maxUses !== null) {
        const reservedByOthers = await prisma.checkoutSession.count({
          where: {
            couponCode: normalized,
            status: 'PENDING',
            expiresAt: { gt: new Date() },
            userId: { not: userId },
          },
        });
        if (coupon.currentUses + reservedByOthers >= coupon.maxUses) {
          return { success: false, statusCode: 422, reason: 'Cupom sem usos disponíveis.' };
        }
      }

      discountAmount = eligibility.discountAmount;
      amount = Math.max(0, Math.round((amount - discountAmount) * 100) / 100);
      normalizedCouponCode = normalized;
    }

    const provider = getPaymentProvider();
    const { providerSessionId, checkoutUrl } = await provider.createCheckoutSession({
      userId,
      userEmail: user.email,
      planType,
      planName: plan.name,
      amount,
      currency: 'BRL',
      successUrl: env.PAYMENT_SUCCESS_URL,
      cancelUrl: env.PAYMENT_CANCEL_URL,
    });

    await prisma.checkoutSession.create({
      data: {
        userId,
        planId: plan.id,
        provider: provider.name,
        providerSessionId,
        status: 'PENDING',
        amount,
        discountAmount,
        couponCode: normalizedCouponCode,
        checkoutUrl,
        expiresAt: new Date(Date.now() + CHECKOUT_EXPIRATION_MS),
      },
    });

    return { success: true, checkoutUrl };
  }

  async getInvoices(userId: string): Promise<InvoiceView[]> {
    const invoices = await prisma.invoice.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return invoices.map((invoice) => ({
      id: invoice.id,
      provider: invoice.provider,
      amount: Number(invoice.amount),
      currency: invoice.currency,
      status: invoice.status,
      paidAt: invoice.paidAt?.toISOString() ?? null,
      periodStart: invoice.periodStart.toISOString(),
      periodEnd: invoice.periodEnd.toISOString(),
      hostedInvoiceUrl: invoice.hostedInvoiceUrl,
    }));
  }

  /** Desfaz o cancelamento agendado: a assinatura volta a renovar e o acesso não termina no fim do período. */
  async reactivateSubscription(userId: string): Promise<ReactivateSubscriptionResult> {
    const subscription = await prisma.userSubscription.findUnique({ where: { userId } });

    if (!subscription) {
      return { success: false, statusCode: 404, reason: 'Assinatura não encontrada.' };
    }

    if (!subscription.providerSubscriptionId) {
      return { success: false, statusCode: 409, reason: 'Esta assinatura não está vinculada a um gateway de pagamento.' };
    }

    if (!subscription.cancelAtPeriodEnd) {
      return { success: false, statusCode: 409, reason: 'Esta assinatura não está com cancelamento agendado.' };
    }

    try {
      await getPaymentProvider().resumeSubscription(subscription.providerSubscriptionId);
    } catch (error) {
      if (error instanceof ReactivationNotSupportedError) {
        return { success: false, statusCode: 409, reason: 'Este meio de pagamento não permite reativar. Assine de novo na aba Plano.' };
      }
      throw error;
    }

    await prisma.userSubscription.update({ where: { userId }, data: { cancelAtPeriodEnd: false } });
    await this.refreshPlanCaches(userId);

    return { success: true, cancelAtPeriodEnd: false };
  }

  /**
   * Cancelar ou reativar não troca o plano, mas muda o que o app mostra (cancelada, acesso até X). O auth
   * guarda o plano em cache por 120 s e só o invalida pelo evento: sem ele a aba Plano ficaria desatualizada.
   */
  private async refreshPlanCaches(userId: string): Promise<void> {
    await billingService.invalidateCache(userId);
    const info = await billingService.getSubscriptionInfo(userId);
    await publishPlanUpdated({ userId, newPlanType: info.planType, source: 'subscription-cancel-state' });
  }

  async cancelSubscription(userId: string): Promise<CancelSubscriptionResult> {
    const subscription = await prisma.userSubscription.findUnique({ where: { userId } });

    if (!subscription) {
      return { success: false, statusCode: 404, reason: 'Assinatura não encontrada.' };
    }

    if (!subscription.providerSubscriptionId) {
      return {
        success: false,
        statusCode: 409,
        reason: 'Esta assinatura não está vinculada a um gateway de pagamento.',
      };
    }

    const provider = getPaymentProvider();
    await provider.cancelSubscription(subscription.providerSubscriptionId, true);

    await prisma.userSubscription.update({
      where: { userId },
      data: { cancelAtPeriodEnd: true },
    });

    await this.refreshPlanCaches(userId);

    return { success: true, cancelAtPeriodEnd: true };
  }

  /**
   * Processa um webhook com assinatura validada pelo provider. Retorna o status HTTP a
   * responder: 200 em reentrega de evento já tratado (`PROCESSED`/`IGNORED`) ou fora do nosso domínio
   * (`type === 'unknown'`); 409 quando outra entrega do mesmo evento ainda o processa (o provider
   * reenvia). Falha no processamento relança o erro (5xx) e deixa o evento `FAILED`: a reentrega do
   * provider é a retentativa (BIL-02).
   */
  async handleWebhook(rawBody: string, headers: Record<string, string | undefined>): Promise<{ statusCode: number }> {
    const provider = getPaymentProvider();
    const event = await provider.verifyAndParseWebhook(rawBody, headers);

    if (!event) {
      return { statusCode: 401 };
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = { raw: rawBody };
    }

    const claimed = await this.claimPaymentEvent(provider.name, event, payload);
    if (claimed.kind === 'done') return { statusCode: 200 };
    if (claimed.kind === 'busy') return { statusCode: 409 };
    const paymentEventId = claimed.id;

    try {
      const resolvedEvent = await this.resolveEventUser(event);

      if (resolvedEvent.type === 'unknown' || !resolvedEvent.userId) {
        await prisma.paymentEvent.update({
          where: { id: paymentEventId },
          data: { status: 'IGNORED', processedAt: new Date() },
        });
        return { statusCode: 200 };
      }

      await this.applyEvent(resolvedEvent, provider.name);
      await prisma.paymentEvent.update({
        where: { id: paymentEventId },
        data: { status: 'PROCESSED', processedAt: new Date() },
      });
    } catch (err) {
      await prisma.paymentEvent.update({
        where: { id: paymentEventId },
        data: {
          status: 'FAILED',
          processedAt: new Date(),
          error: err instanceof Error ? err.message : String(err),
        },
      });
      throw err;
    }

    return { statusCode: 200 };
  }

  /**
   * Grava o evento (único por `providerEventId`) ou, na reentrega, decide se ele deve ser reprocessado.
   * `PROCESSED`/`IGNORED` são finais (no-op, o que também barra replay). `FAILED`, ou `RECEIVED` parado
   * há mais de `EVENT_PROCESSING_STALE_MS`, é reassumido por um `updateMany` condicional, de modo que
   * só uma entrega concorrente vence. Em `RECEIVED`, `processedAt` guarda o instante da reassunção.
   */
  private async claimPaymentEvent(
    providerName: string,
    event: PaymentWebhookEvent,
    payload: unknown,
  ): Promise<{ kind: 'claimed'; id: string } | { kind: 'done' } | { kind: 'busy' }> {
    try {
      const created = await prisma.paymentEvent.create({
        data: {
          provider: providerName,
          providerEventId: event.providerEventId,
          type: event.type,
          payload: payload as any,
          status: 'RECEIVED',
        },
      });
      return { kind: 'claimed', id: created.id };
    } catch (err) {
      if (!isUniqueConstraintError(err)) throw err;
    }

    const existing = await prisma.paymentEvent.findUnique({
      where: { providerEventId: event.providerEventId },
      select: { id: true, status: true },
    });
    if (!existing) return { kind: 'busy' };
    if (existing.status === 'PROCESSED' || existing.status === 'IGNORED') return { kind: 'done' };

    const staleBefore = new Date(Date.now() - EVENT_PROCESSING_STALE_MS);
    const claim = await prisma.paymentEvent.updateMany({
      where: {
        id: existing.id,
        OR: [
          { status: 'FAILED' },
          {
            status: 'RECEIVED',
            OR: [
              { processedAt: { lt: staleBefore } },
              { processedAt: null, createdAt: { lt: staleBefore } },
            ],
          },
        ],
      },
      data: { status: 'RECEIVED', processedAt: new Date(), error: null },
    });

    return claim.count === 1 ? { kind: 'claimed', id: existing.id } : { kind: 'busy' };
  }

  /**
   * Faturas do Stripe nas versões recentes da API podem chegar sem o userId que o provider
   * sabe ler. Com o id da assinatura, o dono sai do banco (`providerSubscriptionId` é
   * único), e o evento continua valendo mesmo que o formato do gateway mude de novo.
   */
  private async resolveEventUser(event: PaymentWebhookEvent): Promise<PaymentWebhookEvent> {
    if (event.type === 'unknown' || event.userId || !event.providerSubscriptionId) {
      return event;
    }

    const subscription = await prisma.userSubscription.findUnique({
      where: { providerSubscriptionId: event.providerSubscriptionId },
      select: { userId: true },
    });

    return subscription ? { ...event, userId: subscription.userId } : event;
  }

  // `handleWebhook` já filtra `type === 'unknown'` antes de chamar este método, mas
  // `PaymentWebhookEvent` é uma interface única (não uma union discriminada por variante),
  // então o TypeScript não consegue provar essa exaustividade sozinho — o `default` abaixo
  // é inalcançável em runtime, mantido só para satisfazer o compilador sem um cast.
  private async applyEvent(event: PaymentWebhookEvent, providerName: string): Promise<void> {
    switch (event.type) {
      case 'checkout.completed':
        await this.handleCheckoutCompleted(event, providerName);
        return;
      case 'invoice.paid':
        await this.handleInvoicePaid(event, providerName);
        return;
      case 'payment.failed':
        await this.handlePaymentFailed(event);
        return;
      case 'subscription.canceled':
        await this.handleSubscriptionCanceled(event);
        return;
      /* istanbul ignore next -- inalcançável: handleWebhook já filtrou 'unknown' antes de chamar applyEvent */
      default:
        return;
    }
  }

  /**
   * O checkout concluído ativa o acesso ao plano imediatamente — não espera a primeira
   * fatura (`invoice.paid`), que normalmente chega logo em seguida e é quem envia o
   * recibo por e-mail. Redime o cupom aqui (não na criação do checkout): só faz sentido
   * consumir o cupom quando o pagamento de fato aconteceu.
   */
  private async handleCheckoutCompleted(event: PaymentWebhookEvent, providerName: string): Promise<void> {
    if (!event.userId || !event.providerSessionId) return;

    const checkoutSession = await prisma.checkoutSession.findUnique({
      where: { providerSessionId: event.providerSessionId },
      include: { plan: true },
    });

    if (!checkoutSession) {
      throw new Error(`CheckoutSession não encontrado para providerSessionId=${event.providerSessionId}`);
    }

    const existingSubscription = await prisma.userSubscription.findUnique({
      where: { userId: event.userId },
      select: { hadTrial: true, status: true, providerSubscriptionId: true, cancelAtPeriodEnd: true },
    });

    // Duas sessões abertas ao mesmo tempo (ou uma aberta antes de a primeira pagar) podem terminar em duas
    // assinaturas no gateway. A primeira a confirmar vale; a nova é cancelada na hora, para não cobrar em
    // duplicidade (o estorno do que já foi cobrado é no gateway). Falha ao cancelar falha o evento e o
    // provedor reenvia (BIL-03).
    if (
      event.providerSubscriptionId
      && isRenewingPaidSubscription(existingSubscription)
      && existingSubscription.providerSubscriptionId !== event.providerSubscriptionId
    ) {
      try {
        await getPaymentProvider().cancelSubscription(event.providerSubscriptionId, false);
      } catch (error) {
        // Reentrega: o cancelamento anterior deu certo e o update da sessao falhou. Ja cancelada
        // no gateway e o resultado esperado; segue para marcar a sessao como FAILED.
        if (!(error instanceof SubscriptionNotFoundError)) throw error;
      }
      await prisma.checkoutSession.update({ where: { id: checkoutSession.id }, data: { status: 'FAILED' } });
      createServiceLogger('PaymentService').warn(
        { userId: event.userId, duplicateProviderSubscriptionId: event.providerSubscriptionId },
        'checkout.completed de um usuário que já tem assinatura paga ativa: a assinatura nova foi cancelada no gateway',
      );
      return;
    }

    const hadTrial = Boolean(
      existingSubscription?.hadTrial || existingSubscription?.status === SubscriptionStatus.TRIAL,
    );

    const currentPeriodEnd = event.periodEnd ?? new Date(Date.now() + DEFAULT_PERIOD_MS);

    await prisma.userSubscription.upsert({
      where: { userId: event.userId },
      create: {
        userId: event.userId,
        planId: checkoutSession.planId,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
        provider: providerName,
        providerCustomerId: event.providerCustomerId,
        providerSubscriptionId: event.providerSubscriptionId,
        currentPeriodEnd,
        cancelAtPeriodEnd: false,
      },
      update: {
        planId: checkoutSession.planId,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
        provider: providerName,
        providerCustomerId: event.providerCustomerId,
        providerSubscriptionId: event.providerSubscriptionId,
        currentPeriodEnd,
        cancelAtPeriodEnd: false,
      },
    });

    if (checkoutSession.plan.type === PlanType.FAMILY) {
      await billingService.ensureFamilyGroup(event.userId);
    }

    await prisma.checkoutSession.update({
      where: { id: checkoutSession.id },
      data: { status: 'COMPLETED' },
    });

    if (checkoutSession.couponCode) {
      await this.redeemCoupon(event.userId, checkoutSession.couponCode, checkoutSession.id, Number(checkoutSession.discountAmount ?? 0));
    }

    await billingService.notifyOwnerAndFamily(event.userId);
  }

  private async redeemCoupon(
    userId: string,
    couponCode: string,
    subscriptionId: string,
    discountAmount: number,
  ): Promise<void> {
    const coupon = await prisma.coupon.findUnique({ where: { code: couponCode } });
    if (!coupon) return;

    const alreadyRedeemed = await prisma.couponRedemption.findUnique({
      where: { couponId_userId: { couponId: coupon.id, userId } },
    });
    if (alreadyRedeemed) return;

    // O pagamento já foi feito com o desconto; se o cupom esgotou nesse meio tempo, o contador não pode
    // passar do limite. Os dois incrementos são condicionais e, se algum falha, nada é gravado (BIL-06).
    try {
      await prisma.$transaction(async (tx) => {
        const couponClaim = await tx.coupon.updateMany({
          where: { id: coupon.id, OR: [{ maxUses: null }, { currentUses: { lt: tx.coupon.fields.maxUses } }] },
          data: { currentUses: { increment: 1 } },
        });
        if (couponClaim.count === 0) throw new CouponExhaustedError();

        const promotionClaim = await tx.promotion.updateMany({
          where: {
            id: coupon.promotionId,
            OR: [{ maxRedemptions: null }, { currentRedemptions: { lt: tx.promotion.fields.maxRedemptions } }],
          },
          data: { currentRedemptions: { increment: 1 } },
        });
        if (promotionClaim.count === 0) throw new CouponExhaustedError();

        await tx.couponRedemption.create({
          data: { couponId: coupon.id, userId, subscriptionId, discountAmount },
        });
      });
    } catch (err) {
      if (!(err instanceof CouponExhaustedError)) throw err;
      createServiceLogger('PaymentService').warn({ couponId: coupon.id, userId }, 'Cupom esgotado antes da confirmação do pagamento; resgate não registrado');
    }
  }

  /**
   * O Stripe não garante ordem de entrega: um `invoice.paid`/`payment.failed`/
   * `subscription.canceled` tardio pode chegar para uma assinatura (`sub_old`) que já não é
   * mais a vinculada ao usuário (ele trocou de assinatura no gateway nesse meio tempo). Sem
   * essa checagem, o evento tardio mudaria o status e dispararia e-mail sobre a assinatura
   * errada (M2 / C6.1).
   */
  private isStaleSubscriptionEvent(
    event: PaymentWebhookEvent,
    subscription: { providerSubscriptionId: string | null },
  ): boolean {
    return Boolean(event.providerSubscriptionId)
      && subscription.providerSubscriptionId !== event.providerSubscriptionId;
  }

  /** Fatura paga (primeira ou renovação): registra o recibo e mantém o período em dia. */
  private async handleInvoicePaid(event: PaymentWebhookEvent, providerName: string): Promise<void> {
    if (!event.userId || !event.invoice) return;

    // upsert: se o processamento anterior gravou a fatura e falhou depois, a retentativa não pode
    // morrer na unique de `providerInvoiceId` (BIL-02).
    await prisma.invoice.upsert({
      where: { providerInvoiceId: event.invoice.providerInvoiceId },
      create: {
        userId: event.userId,
        provider: providerName,
        providerInvoiceId: event.invoice.providerInvoiceId,
        amount: event.invoice.amount,
        currency: event.invoice.currency,
        status: 'PAID',
        paidAt: new Date(),
        periodStart: event.invoice.periodStart,
        periodEnd: event.invoice.periodEnd,
        hostedInvoiceUrl: event.invoice.hostedInvoiceUrl,
      },
      update: {},
    });

    const subscription = await prisma.userSubscription.findUnique({ where: { userId: event.userId } });
    if (subscription) {
      if (this.isStaleSubscriptionEvent(event, subscription)) {
        createServiceLogger('PaymentService').info(
          {
            userId: event.userId,
            eventProviderSubscriptionId: event.providerSubscriptionId,
            currentProviderSubscriptionId: subscription.providerSubscriptionId,
          },
          `invoice.paid ignorado: assinatura ${event.providerSubscriptionId} não é a atual`,
        );
        return;
      }

      await prisma.userSubscription.update({
        where: { userId: event.userId },
        data: { status: SubscriptionStatus.ACTIVE, currentPeriodEnd: event.invoice.periodEnd },
      });
      await billingService.invalidateCache(event.userId);
    }

    await notifyUser(event.userId, {
      templateKey: 'payment-confirmed',
      templateData: {
        amount: event.invoice.amount,
        currency: event.invoice.currency,
        periodEnd: event.invoice.periodEnd.toISOString(),
        hostedInvoiceUrl: event.invoice.hostedInvoiceUrl ?? null,
      },
      subject: 'Pagamento confirmado — FinWise',
      fallbackBody: `Recebemos seu pagamento de ${event.invoice.currency} ${event.invoice.amount.toFixed(2)}.`,
      idempotencyKey: `payment-confirmed:${event.invoice.providerInvoiceId}`,
    });
  }

  private async handlePaymentFailed(event: PaymentWebhookEvent): Promise<void> {
    if (!event.userId) return;

    const subscription = await prisma.userSubscription.findUnique({ where: { userId: event.userId } });
    if (subscription) {
      if (this.isStaleSubscriptionEvent(event, subscription)) {
        createServiceLogger('PaymentService').info(
          {
            userId: event.userId,
            eventProviderSubscriptionId: event.providerSubscriptionId,
            currentProviderSubscriptionId: subscription.providerSubscriptionId,
          },
          `payment.failed ignorado: assinatura ${event.providerSubscriptionId} não é a atual`,
        );
        return;
      }

      await prisma.userSubscription.update({
        where: { userId: event.userId },
        data: { status: SubscriptionStatus.PAST_DUE },
      });
      await billingService.invalidateCache(event.userId);
    }

    await notifyUser(event.userId, {
      templateKey: 'payment-failed',
      templateData: { eventId: event.providerEventId },
      subject: 'Não conseguimos processar seu pagamento — FinWise',
      fallbackBody: 'Houve uma falha ao cobrar sua assinatura. Atualize seu método de pagamento para evitar interrupção do acesso.',
      idempotencyKey: `payment-failed:${event.providerEventId}`,
    });
  }

  /**
   * O Stripe não garante ordem de entrega e reenvia por até 3 dias: se o usuário voltou
   * para FREE e assinou de novo antes deste `customer.subscription.deleted` chegar, o
   * evento é da assinatura antiga (`sub_old`) e não pode derrubar a assinatura atual
   * (`sub_new`). Só rebaixa quando o evento não traz `providerSubscriptionId` (formato
   * legado / provider sem esse dado) ou quando ele é igual ao gravado no banco.
   */
  private async handleSubscriptionCanceled(event: PaymentWebhookEvent): Promise<void> {
    if (!event.userId) return;

    const subscription = await prisma.userSubscription.findUnique({ where: { userId: event.userId } });
    if (!subscription) return;

    if (this.isStaleSubscriptionEvent(event, subscription)) {
      createServiceLogger('PaymentService').info(
        {
          userId: event.userId,
          canceledProviderSubscriptionId: event.providerSubscriptionId,
          currentProviderSubscriptionId: subscription.providerSubscriptionId,
        },
        `subscription.canceled ignorado: assinatura ${event.providerSubscriptionId} não é a atual`,
      );
      return;
    }

    const freePlan = await prisma.plan.findUnique({ where: { type: PlanType.FREE } });
    if (!freePlan) return;

    await prisma.userSubscription.update({
      where: { userId: event.userId },
      data: {
        planId: freePlan.id,
        status: SubscriptionStatus.ACTIVE,
        provider: null,
        providerCustomerId: null,
        providerSubscriptionId: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      },
    });

    // Membros do grupo familiar perdem o plano herdado junto com o dono.
    await billingService.notifyOwnerAndFamily(event.userId);
  }
}

export const paymentService = new PaymentService();
