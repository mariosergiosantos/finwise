jest.mock('../../config/env', () => ({
  env: {
    PAYMENTS_ENABLED: true,
    ALLOW_DEMO_PLAN_CHANGE: false,
    PAYMENT_PROVIDER: 'stripe',
    PAYMENT_SUCCESS_URL: 'https://app.test/settings?checkout=success',
    PAYMENT_CANCEL_URL: 'https://app.test/settings?checkout=cancel',
  },
}));

jest.mock('../../lib/prisma', () => ({
  prisma: {
    plan: { findUnique: jest.fn() },
    coupon: { findUnique: jest.fn(), updateMany: jest.fn(), fields: { maxUses: 'coupon.maxUses' } },
    couponRedemption: { findUnique: jest.fn(), create: jest.fn() },
    promotion: { updateMany: jest.fn(), fields: { maxRedemptions: 'promotion.maxRedemptions' } },
    checkoutSession: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), count: jest.fn() },
    $transaction: jest.fn(),
    invoice: { findMany: jest.fn(), create: jest.fn(), upsert: jest.fn() },
    paymentEvent: { create: jest.fn(), update: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn() },
    userSubscription: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn() },
  },
}));

jest.mock('../../lib/auth-service.client', () => ({ getInternalUserById: jest.fn() }));
jest.mock('../../lib/events', () => ({ publishPlanUpdated: jest.fn() }));
jest.mock('../../lib/notify-user', () => ({
  notifyUser: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../lib/payments/provider-factory', () => ({ getPaymentProvider: jest.fn() }));
jest.mock('../../lib/events', () => ({ publishPlanUpdated: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../lib/logger-instance', () => ({ createServiceLogger: jest.fn() }));
jest.mock('../billing/billing.service', () => ({
  billingService: {
    invalidateCache: jest.fn(),
    getSubscriptionInfo: jest.fn(),
    notifyOwnerAndFamily: jest.fn(),
    ensureFamilyGroup: jest.fn(),
  },
}));

import { PlanType, SubscriptionStatus } from '@prisma/client';
import { getInternalUserById } from '../../lib/auth-service.client';
import { createServiceLogger } from '../../lib/logger-instance';
import { publishPlanUpdated } from '../../lib/events';
import { notifyUser } from '../../lib/notify-user';
import { ReactivationNotSupportedError, SubscriptionNotFoundError } from '../../lib/payments/payment-provider.interface';
import { getPaymentProvider } from '../../lib/payments/provider-factory';
import { prisma } from '../../lib/prisma';
import { billingService } from '../billing/billing.service';
import { PaymentService } from './payment.service';

describe('PaymentService', () => {
  const service = new PaymentService();
  const fakeProvider = {
    name: 'stripe' as const,
    createCheckoutSession: jest.fn(),
    verifyAndParseWebhook: jest.fn(),
    cancelSubscription: jest.fn(),
    resumeSubscription: jest.fn(),
  };
  const fakeLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    (getPaymentProvider as jest.Mock).mockReturnValue(fakeProvider);
    (createServiceLogger as jest.Mock).mockReturnValue(fakeLogger);
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma));
    (prisma.coupon.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.promotion.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.checkoutSession.count as jest.Mock).mockResolvedValue(0);
  });

  describe('getConfig', () => {
    it('echoes the env flags and provider', () => {
      expect(service.getConfig()).toEqual({ paymentsEnabled: true, provider: 'stripe', demoPlanChange: false });
    });
  });

  describe('createCheckout', () => {
    it('rejects FREE plan checkout', async () => {
      await expect(service.createCheckout('user-1', PlanType.FREE)).resolves.toEqual({
        success: false,
        statusCode: 400,
        reason: 'O plano Gratuito não requer checkout.',
      });
      expect(prisma.plan.findUnique).not.toHaveBeenCalled();
    });

    it('returns 404 when the plan does not exist or is inactive', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.createCheckout('user-1', PlanType.PRO)).resolves.toEqual({
        success: false,
        statusCode: 404,
        reason: 'Plano não encontrado.',
      });
    });

    describe('assinatura paga ativa (BIL-03)', () => {
      beforeEach(() => {
        (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-family', isActive: true, name: 'Família', price: 49.9 });
        (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
        fakeProvider.createCheckoutSession.mockResolvedValue({ providerSessionId: 'cs_new', checkoutUrl: 'https://checkout.test/cs_new' });
        (prisma.checkoutSession.create as jest.Mock).mockResolvedValue({});
      });

      it('PAST_DUE (cobranca recusada) tem mensagem propria: regularize a forma de pagamento, nao "mude de plano"', async () => {
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
          status: SubscriptionStatus.PAST_DUE, providerSubscriptionId: 'sub_old', cancelAtPeriodEnd: false,
        });

        const result = await service.createCheckout('user-1', PlanType.FAMILY);

        expect(result).toEqual({
          success: false,
          statusCode: 409,
          reason: expect.stringContaining('forma de pagamento'),
        });
        expect((result as { reason: string }).reason).not.toContain('mudança de plano');
        expect(fakeProvider.createCheckoutSession).not.toHaveBeenCalled();
        expect(prisma.checkoutSession.create).not.toHaveBeenCalled();
      });

      it.each([SubscriptionStatus.ACTIVE])(
        'answers 409 and creates no session when the user already pays (%s)',
        async (status) => {
          (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
            status, providerSubscriptionId: 'sub_old', cancelAtPeriodEnd: false,
          });

          const result = await service.createCheckout('user-1', PlanType.FAMILY);

          expect(result).toEqual({
            success: false,
            statusCode: 409,
            reason: expect.stringContaining('já tem uma assinatura paga'),
          });
          expect(fakeProvider.createCheckoutSession).not.toHaveBeenCalled();
          expect(prisma.checkoutSession.create).not.toHaveBeenCalled();
          expect(prisma.userSubscription.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'user-1' } }));
        },
      );

      it.each([
        ['trial without a gateway subscription', { status: SubscriptionStatus.TRIAL, providerSubscriptionId: null, cancelAtPeriodEnd: false }],
        ['free plan without a gateway subscription', { status: SubscriptionStatus.ACTIVE, providerSubscriptionId: null, cancelAtPeriodEnd: false }],
        ['a canceled subscription', { status: SubscriptionStatus.CANCELED, providerSubscriptionId: 'sub_old', cancelAtPeriodEnd: false }],
        ['a subscription already set to end at the period end', { status: SubscriptionStatus.ACTIVE, providerSubscriptionId: 'sub_old', cancelAtPeriodEnd: true }],
        ['no subscription row at all', null],
      ])('still allows checkout for %s', async (_label, subscription) => {
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(subscription);

        await expect(service.createCheckout('user-1', PlanType.FAMILY)).resolves.toEqual({
          success: true,
          checkoutUrl: 'https://checkout.test/cs_new',
        });
      });
    });

    it('returns 404 when the user has no resolvable email', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', isActive: true, name: 'Pro', price: 29.9 });
      (getInternalUserById as jest.Mock).mockResolvedValue(null);

      await expect(service.createCheckout('user-1', PlanType.PRO)).resolves.toEqual({
        success: false,
        statusCode: 404,
        reason: 'Usuário não encontrado.',
      });
    });

    it('creates a checkout session at full price when no coupon is given', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', isActive: true, name: 'Pro', price: 29.9 });
      (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
      fakeProvider.createCheckoutSession.mockResolvedValue({ providerSessionId: 'cs_1', checkoutUrl: 'https://checkout.test/cs_1' });
      (prisma.checkoutSession.create as jest.Mock).mockResolvedValue({});

      await expect(service.createCheckout('user-1', PlanType.PRO)).resolves.toEqual({
        success: true,
        checkoutUrl: 'https://checkout.test/cs_1',
      });

      expect(fakeProvider.createCheckoutSession).toHaveBeenCalledWith(expect.objectContaining({
        userId: 'user-1',
        userEmail: 'user@example.com',
        amount: 29.9,
        currency: 'BRL',
        successUrl: 'https://app.test/settings?checkout=success',
        cancelUrl: 'https://app.test/settings?checkout=cancel',
      }));
      expect(prisma.checkoutSession.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-1',
          planId: 'plan-pro',
          provider: 'stripe',
          providerSessionId: 'cs_1',
          status: 'PENDING',
          amount: 29.9,
          discountAmount: undefined,
          couponCode: undefined,
        }),
      });
    });

    it('applies an eligible coupon discount to the checkout amount', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', isActive: true, name: 'Pro', price: 29.9 });
      (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
      (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
        id: 'coupon-1',
        code: 'SAVE20',
        isRevoked: false,
        maxUses: null,
        currentUses: 0,
        restrictedToUserId: null,
        expiresAt: null,
        promotionId: 'promotion-1',
        promotion: {
          status: 'ACTIVE',
          startsAt: new Date(Date.now() - 1000),
          expiresAt: null,
          applicablePlanId: null,
          maxRedemptions: null,
          currentRedemptions: 0,
          discountType: 'PERCENTAGE',
          discountValue: 20,
        },
      });
      (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
      fakeProvider.createCheckoutSession.mockResolvedValue({ providerSessionId: 'cs_2', checkoutUrl: 'https://checkout.test/cs_2' });
      (prisma.checkoutSession.create as jest.Mock).mockResolvedValue({});

      await service.createCheckout('user-1', PlanType.PRO, 'save20');

      expect(fakeProvider.createCheckoutSession).toHaveBeenCalledWith(expect.objectContaining({ amount: 23.92 }));
      expect(prisma.checkoutSession.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ amount: 23.92, discountAmount: 5.98, couponCode: 'SAVE20' }),
      });
    });

    describe('reserva de usos do cupom no checkout (BIL-06)', () => {
      function arrangeCoupon(overrides: Record<string, unknown>) {
        (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', isActive: true, name: 'Pro', price: 29.9 });
        (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
        (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
          id: 'coupon-1',
          code: 'ONCE',
          isRevoked: false,
          maxUses: 1,
          currentUses: 0,
          restrictedToUserId: null,
          expiresAt: null,
          promotionId: 'promotion-1',
          promotion: {
            status: 'ACTIVE',
            startsAt: new Date(Date.now() - 1000),
            expiresAt: null,
            applicablePlanId: null,
            maxRedemptions: null,
            currentRedemptions: 0,
            discountType: 'PERCENTAGE',
            discountValue: 20,
          },
          ...overrides,
        });
        (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
        fakeProvider.createCheckoutSession.mockResolvedValue({ providerSessionId: 'cs_x', checkoutUrl: 'https://checkout.test/cs_x' });
        (prisma.checkoutSession.create as jest.Mock).mockResolvedValue({});
      }

      it('recusa o checkout quando os usos restantes já estão reservados por outras sessões abertas', async () => {
        arrangeCoupon({});
        (prisma.checkoutSession.count as jest.Mock).mockResolvedValue(1);

        await expect(service.createCheckout('user-1', PlanType.PRO, 'once')).resolves.toEqual({
          success: false,
          statusCode: 422,
          reason: 'Cupom sem usos disponíveis.',
        });
        expect(prisma.checkoutSession.count).toHaveBeenCalledWith({
          where: {
            couponCode: 'ONCE',
            status: 'PENDING',
            expiresAt: { gt: expect.any(Date) },
            userId: { not: 'user-1' },
          },
        });
        expect(fakeProvider.createCheckoutSession).not.toHaveBeenCalled();
      });

      it('segue normalmente quando ainda sobra uso depois das reservas', async () => {
        arrangeCoupon({ maxUses: 3, currentUses: 1 });
        (prisma.checkoutSession.count as jest.Mock).mockResolvedValue(1);

        await expect(service.createCheckout('user-1', PlanType.PRO, 'once')).resolves.toEqual({
          success: true,
          checkoutUrl: 'https://checkout.test/cs_x',
        });
      });

      it('não consulta reservas quando o cupom não tem limite de usos', async () => {
        arrangeCoupon({ maxUses: null });

        await service.createCheckout('user-1', PlanType.PRO, 'once');

        expect(prisma.checkoutSession.count).not.toHaveBeenCalled();
      });
    });

    it('propagates a coupon rejection without creating a checkout session', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', isActive: true, name: 'Pro', price: 29.9 });
      (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
      (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.createCheckout('user-1', PlanType.PRO, 'invalid')).resolves.toEqual({
        success: false,
        statusCode: 404,
        reason: 'Cupom inválido ou revogado.',
      });
      expect(fakeProvider.createCheckoutSession).not.toHaveBeenCalled();
      expect(prisma.checkoutSession.create).not.toHaveBeenCalled();
    });
  });

  describe('getInvoices', () => {
    it('maps invoice rows to plain view objects', async () => {
      const paidAt = new Date('2026-01-10T00:00:00.000Z');
      const periodStart = new Date('2026-01-01T00:00:00.000Z');
      const periodEnd = new Date('2026-02-01T00:00:00.000Z');
      (prisma.invoice.findMany as jest.Mock).mockResolvedValue([{
        id: 'invoice-1',
        provider: 'stripe',
        amount: { valueOf: () => 29.9 },
        currency: 'BRL',
        status: 'PAID',
        paidAt,
        periodStart,
        periodEnd,
        hostedInvoiceUrl: 'https://invoice.test/1',
      }]);

      await expect(service.getInvoices('user-1')).resolves.toEqual([{
        id: 'invoice-1',
        provider: 'stripe',
        amount: 29.9,
        currency: 'BRL',
        status: 'PAID',
        paidAt: paidAt.toISOString(),
        periodStart: periodStart.toISOString(),
        periodEnd: periodEnd.toISOString(),
        hostedInvoiceUrl: 'https://invoice.test/1',
      }]);
    });

    it('falls back to null when the invoice has no paidAt yet', async () => {
      (prisma.invoice.findMany as jest.Mock).mockResolvedValue([{
        id: 'invoice-1',
        provider: 'stripe',
        amount: { valueOf: () => 29.9 },
        currency: 'BRL',
        status: 'OPEN',
        paidAt: null,
        periodStart: new Date('2026-01-01T00:00:00.000Z'),
        periodEnd: new Date('2026-02-01T00:00:00.000Z'),
        hostedInvoiceUrl: null,
      }]);

      const [invoice] = await service.getInvoices('user-1');
      expect(invoice.paidAt).toBeNull();
      expect(invoice.hostedInvoiceUrl).toBeNull();
    });
  });

  describe('reactivateSubscription', () => {
    it('returns 404 when there is no subscription', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.reactivateSubscription('user-1')).resolves.toEqual({
        success: false,
        statusCode: 404,
        reason: 'Assinatura não encontrada.',
      });
    });

    it('returns 409 when the subscription has no provider link', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: null, cancelAtPeriodEnd: true });

      await expect(service.reactivateSubscription('user-1')).resolves.toMatchObject({ success: false, statusCode: 409 });
      expect(fakeProvider.resumeSubscription).not.toHaveBeenCalled();
    });

    it('returns 409 when the cancellation is not scheduled (nothing to undo)', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: 'sub_1', cancelAtPeriodEnd: false });

      await expect(service.reactivateSubscription('user-1')).resolves.toEqual({
        success: false,
        statusCode: 409,
        reason: 'Esta assinatura não está com cancelamento agendado.',
      });
      expect(fakeProvider.resumeSubscription).not.toHaveBeenCalled();
    });

    it('resumes at the provider, clears the flag locally and drops the cache', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: 'sub_1', cancelAtPeriodEnd: true });
      fakeProvider.resumeSubscription.mockResolvedValue(undefined);
      (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

      (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({ planType: PlanType.PRO });

      await expect(service.reactivateSubscription('user-1')).resolves.toEqual({ success: true, cancelAtPeriodEnd: false });

      // O auth guarda o plano em cache por 120 s: sem o evento a aba Plano mostraria o estado antigo.
      expect(publishPlanUpdated).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-1', newPlanType: PlanType.PRO }));
      expect(fakeProvider.resumeSubscription).toHaveBeenCalledWith('sub_1');
      expect(prisma.userSubscription.update).toHaveBeenCalledWith({ where: { userId: 'user-1' }, data: { cancelAtPeriodEnd: false } });
      expect(billingService.invalidateCache).toHaveBeenCalledWith('user-1');
    });

    // Mercado Pago cancela na hora e de forma irreversivel: nao ha como "desfazer".
    it('returns 409 asking for a new subscription when the gateway cannot reactivate', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: 'sub_1', cancelAtPeriodEnd: true });
      fakeProvider.resumeSubscription.mockRejectedValue(new ReactivationNotSupportedError('mercadopago'));

      await expect(service.reactivateSubscription('user-1')).resolves.toEqual({
        success: false,
        statusCode: 409,
        reason: 'Este meio de pagamento não permite reativar. Assine de novo na aba Plano.',
      });
      expect(prisma.userSubscription.update).not.toHaveBeenCalled();
    });
  });

  describe('cancelSubscription', () => {
    it('returns 404 when there is no subscription', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.cancelSubscription('user-1')).resolves.toEqual({
        success: false,
        statusCode: 404,
        reason: 'Assinatura não encontrada.',
      });
    });

    it('returns 409 when the subscription has no provider link', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: null });

      await expect(service.cancelSubscription('user-1')).resolves.toEqual({
        success: false,
        statusCode: 409,
        reason: 'Esta assinatura não está vinculada a um gateway de pagamento.',
      });
    });

    it('cancels at period end via the provider and marks the flag locally', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: 'sub_1' });
      fakeProvider.cancelSubscription.mockResolvedValue(undefined);
      (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

      (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({ planType: PlanType.PRO });

      await expect(service.cancelSubscription('user-1')).resolves.toEqual({ success: true, cancelAtPeriodEnd: true });
      expect(publishPlanUpdated).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-1', newPlanType: PlanType.PRO }));

      expect(fakeProvider.cancelSubscription).toHaveBeenCalledWith('sub_1', true);
      expect(prisma.userSubscription.update).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: { cancelAtPeriodEnd: true },
      });
      expect(billingService.invalidateCache).toHaveBeenCalledWith('user-1');
    });
  });

  describe('handleWebhook', () => {
    it('returns 401 without persisting anything when the signature is invalid', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue(null);

      await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 401 });
      expect(prisma.paymentEvent.create).not.toHaveBeenCalled();
    });

    describe('reentrega de um evento já gravado (BIL-02)', () => {
      const failedCheckout = {
        providerEventId: 'evt_retry',
        type: 'checkout.completed',
        userId: 'user-1',
        providerSessionId: 'cs_1',
        providerSubscriptionId: 'sub_1',
        providerCustomerId: 'cus_1',
      };

      beforeEach(() => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue(failedCheckout);
        (prisma.paymentEvent.create as jest.Mock).mockRejectedValue({ code: 'P2002' });
        (prisma.checkoutSession.findUnique as jest.Mock).mockResolvedValue({
          id: 'cs-row', planId: 'plan-pro', plan: { type: PlanType.PRO }, couponCode: null,
        });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
      });

      it('is a 200 no-op when the event was already PROCESSED', async () => {
        (prisma.paymentEvent.findUnique as jest.Mock).mockResolvedValue({ id: 'pe-9', status: 'PROCESSED' });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.paymentEvent.updateMany).not.toHaveBeenCalled();
        expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
      });

      it('is a 200 no-op when the event was already IGNORED', async () => {
        (prisma.paymentEvent.findUnique as jest.Mock).mockResolvedValue({ id: 'pe-9', status: 'IGNORED' });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });
        expect(prisma.paymentEvent.updateMany).not.toHaveBeenCalled();
      });

      it('reprocesses a FAILED event: claims it, applies it and marks it PROCESSED', async () => {
        (prisma.paymentEvent.findUnique as jest.Mock).mockResolvedValue({ id: 'pe-9', status: 'FAILED' });
        (prisma.paymentEvent.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.paymentEvent.updateMany).toHaveBeenCalledWith({
          where: {
            id: 'pe-9',
            OR: [
              { status: 'FAILED' },
              {
                status: 'RECEIVED',
                OR: [
                  { processedAt: { lt: expect.any(Date) } },
                  { processedAt: null, createdAt: { lt: expect.any(Date) } },
                ],
              },
            ],
          },
          data: { status: 'RECEIVED', processedAt: expect.any(Date), error: null },
        });
        expect(prisma.userSubscription.upsert).toHaveBeenCalledTimes(1);
        expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
          where: { id: 'pe-9' },
          data: { status: 'PROCESSED', processedAt: expect.any(Date) },
        });
      });

      it('marks the event FAILED again and rethrows (5xx) when the retry fails too', async () => {
        (prisma.paymentEvent.findUnique as jest.Mock).mockResolvedValue({ id: 'pe-9', status: 'FAILED' });
        (prisma.paymentEvent.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
        (prisma.checkoutSession.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(service.handleWebhook('{}', {})).rejects.toThrow(/CheckoutSession não encontrado/);

        expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
          where: { id: 'pe-9' },
          data: expect.objectContaining({ status: 'FAILED' }),
        });
      });

      it('answers 409 (provider retries later) without processing when another delivery holds the event', async () => {
        (prisma.paymentEvent.findUnique as jest.Mock).mockResolvedValue({ id: 'pe-9', status: 'RECEIVED' });
        (prisma.paymentEvent.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 409 });

        expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
        expect(prisma.paymentEvent.update).not.toHaveBeenCalled();
      });

      it('answers 409 when the row vanished between the conflict and the lookup', async () => {
        (prisma.paymentEvent.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 409 });
      });

      it('never reprocesses before verifying the signature', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue(null);

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 401 });

        expect(prisma.paymentEvent.findUnique).not.toHaveBeenCalled();
        expect(prisma.paymentEvent.updateMany).not.toHaveBeenCalled();
      });
    });

    it('rethrows unexpected errors from persisting the event', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue({ providerEventId: 'evt_1', type: 'unknown' });
      (prisma.paymentEvent.create as jest.Mock).mockRejectedValue(new Error('db down'));

      await expect(service.handleWebhook('{}', {})).rejects.toThrow('db down');
    });

    it('stores an unparseable raw body as a raw payload wrapper instead of failing', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue({ providerEventId: 'evt_1', type: 'unknown' });
      (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-1' });

      await expect(service.handleWebhook('{not-json', {})).resolves.toEqual({ statusCode: 200 });

      expect(prisma.paymentEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ payload: { raw: '{not-json' } }),
      });
    });

    it('marks an unknown event type as ignored', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue({ providerEventId: 'evt_1', type: 'unknown' });
      (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-1' });

      await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });
      expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
        where: { id: 'pe-1' },
        data: { status: 'IGNORED', processedAt: expect.any(Date) },
      });
    });

    it('marks an event without a resolvable userId as ignored', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue({ providerEventId: 'evt_1', type: 'invoice.paid' });
      (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-1' });

      await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });
      expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
        where: { id: 'pe-1' },
        data: { status: 'IGNORED', processedAt: expect.any(Date) },
      });
    });

    it('resolves the user by providerSubscriptionId when the provider event has no userId', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue({
        providerEventId: 'evt_20',
        type: 'payment.failed',
        providerSubscriptionId: 'sub_20',
      });
      (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-20' });
      (prisma.userSubscription.findUnique as jest.Mock)
        .mockResolvedValueOnce({ userId: 'user-20' })
        .mockResolvedValueOnce({ id: 'sub-row-20', providerSubscriptionId: 'sub_20' });
      (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

      await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

      expect(prisma.userSubscription.findUnique).toHaveBeenNthCalledWith(1, {
        where: { providerSubscriptionId: 'sub_20' },
        select: { userId: true },
      });
      expect(prisma.userSubscription.update).toHaveBeenCalledWith({
        where: { userId: 'user-20' },
        data: { status: SubscriptionStatus.PAST_DUE },
      });
      expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
        where: { id: 'pe-20' },
        data: { status: 'PROCESSED', processedAt: expect.any(Date) },
      });
    });

    it('ignores the event when the providerSubscriptionId matches no local subscription', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue({
        providerEventId: 'evt_21',
        type: 'invoice.paid',
        providerSubscriptionId: 'sub_unknown',
      });
      (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-21' });
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValueOnce(null);

      await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

      expect(prisma.invoice.upsert).not.toHaveBeenCalled();
      expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
        where: { id: 'pe-21' },
        data: { status: 'IGNORED', processedAt: expect.any(Date) },
      });
    });

    it('marks the event FAILED and rethrows when resolving the user by providerSubscriptionId fails (C6.3)', async () => {
      fakeProvider.verifyAndParseWebhook.mockResolvedValue({
        providerEventId: 'evt_30',
        type: 'payment.failed',
        providerSubscriptionId: 'sub_30',
      });
      (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-30' });
      (prisma.userSubscription.findUnique as jest.Mock).mockRejectedValueOnce(new Error('db down'));

      await expect(service.handleWebhook('{}', {})).rejects.toThrow('db down');

      expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
        where: { id: 'pe-30' },
        data: { status: 'FAILED', processedAt: expect.any(Date), error: 'db down' },
      });
    });

    describe('checkout.completed', () => {
      it('activates the plan, links the family group and redeems the coupon', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_1',
          type: 'checkout.completed',
          userId: 'user-1',
          providerSessionId: 'cs_1',
          providerCustomerId: 'cus_1',
          providerSubscriptionId: 'sub_1',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-1' });
        (prisma.checkoutSession.findUnique as jest.Mock).mockResolvedValue({
          id: 'checkout-1',
          planId: 'plan-family',
          couponCode: 'SAVE20',
          discountAmount: { valueOf: () => 5.98 },
          plan: { type: PlanType.FAMILY },
        });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
        (prisma.checkoutSession.update as jest.Mock).mockResolvedValue({});
        (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({ id: 'coupon-1', promotionId: 'promotion-1' });
        (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.couponRedemption.create as jest.Mock).mockResolvedValue({});
        (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.FAMILY });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(expect.objectContaining({
          where: { userId: 'user-1' },
          create: expect.objectContaining({ planId: 'plan-family', provider: 'stripe', providerSubscriptionId: 'sub_1' }),
        }));
        expect(billingService.ensureFamilyGroup).toHaveBeenCalledWith('user-1');
        expect(prisma.checkoutSession.update).toHaveBeenCalledWith({ where: { id: 'checkout-1' }, data: { status: 'COMPLETED' } });
        expect(prisma.couponRedemption.create).toHaveBeenCalledWith({
          data: { couponId: 'coupon-1', userId: 'user-1', subscriptionId: 'checkout-1', discountAmount: 5.98 },
        });
        // O incremento é condicional: só vale se ainda houver uso (BIL-06).
        expect(prisma.coupon.updateMany).toHaveBeenCalledWith({
          where: { id: 'coupon-1', OR: [{ maxUses: null }, { currentUses: { lt: 'coupon.maxUses' } }] },
          data: { currentUses: { increment: 1 } },
        });
        expect(prisma.promotion.updateMany).toHaveBeenCalledWith({
          where: {
            id: 'promotion-1',
            OR: [{ maxRedemptions: null }, { currentRedemptions: { lt: 'promotion.maxRedemptions' } }],
          },
          data: { currentRedemptions: { increment: 1 } },
        });
        expect(billingService.notifyOwnerAndFamily).toHaveBeenCalledWith('user-1');
        expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
          where: { id: 'pe-1' },
          data: { status: 'PROCESSED', processedAt: expect.any(Date) },
        });
      });

      describe('segunda assinatura paga do mesmo usuário (BIL-03)', () => {
        const checkoutEvent = {
          providerEventId: 'evt_dup',
          type: 'checkout.completed',
          userId: 'user-1',
          providerSessionId: 'cs_2',
          providerCustomerId: 'cus_1',
          providerSubscriptionId: 'sub_new',
        };

        beforeEach(() => {
          fakeProvider.verifyAndParseWebhook.mockResolvedValue(checkoutEvent);
          (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-dup' });
          (prisma.checkoutSession.findUnique as jest.Mock).mockResolvedValue({
            id: 'checkout-2', planId: 'plan-family', couponCode: null, plan: { type: PlanType.FAMILY },
          });
          (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
          (prisma.checkoutSession.update as jest.Mock).mockResolvedValue({});
          (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.FAMILY });
        });

        it('cancels the new gateway subscription at once and keeps the one the user already pays', async () => {
          (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
            hadTrial: false, status: SubscriptionStatus.ACTIVE, providerSubscriptionId: 'sub_old', cancelAtPeriodEnd: false,
          });
          fakeProvider.cancelSubscription.mockResolvedValue(undefined);

          await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

          expect(fakeProvider.cancelSubscription).toHaveBeenCalledWith('sub_new', false);
          expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
          expect(prisma.checkoutSession.update).toHaveBeenCalledWith({ where: { id: 'checkout-2' }, data: { status: 'FAILED' } });
          expect(fakeLogger.warn).toHaveBeenCalled();
          expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
            where: { id: 'pe-dup' },
            data: { status: 'PROCESSED', processedAt: expect.any(Date) },
          });
        });

        it('cancelamento ja feito no gateway (reentrega): ignora SubscriptionNotFoundError e marca a sessao como FAILED', async () => {
          (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
            hadTrial: false, status: SubscriptionStatus.ACTIVE, providerSubscriptionId: 'sub_old', cancelAtPeriodEnd: false,
          });
          fakeProvider.cancelSubscription.mockRejectedValue(new SubscriptionNotFoundError('sub_new'));

          await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

          expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
          expect(prisma.checkoutSession.update).toHaveBeenCalledWith({ where: { id: 'checkout-2' }, data: { status: 'FAILED' } });
        });

        it('fails the event (so the provider retries) when the gateway cancellation fails', async () => {
          (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
            hadTrial: false, status: SubscriptionStatus.ACTIVE, providerSubscriptionId: 'sub_old', cancelAtPeriodEnd: false,
          });
          fakeProvider.cancelSubscription.mockRejectedValue(new Error('gateway down'));

          await expect(service.handleWebhook('{}', {})).rejects.toThrow('gateway down');

          expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
          expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
            where: { id: 'pe-dup' },
            data: expect.objectContaining({ status: 'FAILED' }),
          });
        });

        it.each([
          ['the same subscription (redelivery)', { status: SubscriptionStatus.ACTIVE, providerSubscriptionId: 'sub_new', cancelAtPeriodEnd: false }],
          ['an old one already set to end at the period end', { status: SubscriptionStatus.ACTIVE, providerSubscriptionId: 'sub_old', cancelAtPeriodEnd: true }],
          ['a canceled old one', { status: SubscriptionStatus.CANCELED, providerSubscriptionId: 'sub_old', cancelAtPeriodEnd: false }],
          ['no gateway subscription (trial or free)', { status: SubscriptionStatus.TRIAL, providerSubscriptionId: null, cancelAtPeriodEnd: false }],
        ])('activates the plan normally when the user has %s', async (_label, existing) => {
          (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ hadTrial: false, ...existing });

          await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

          expect(fakeProvider.cancelSubscription).not.toHaveBeenCalled();
          expect(prisma.userSubscription.upsert).toHaveBeenCalledTimes(1);
        });
      });

      it('fails the event when the checkout session cannot be found', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_1',
          type: 'checkout.completed',
          userId: 'user-1',
          providerSessionId: 'cs_missing',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-1' });
        (prisma.checkoutSession.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(service.handleWebhook('{}', {})).rejects.toThrow(/CheckoutSession não encontrado/);

        expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
          where: { id: 'pe-1' },
          data: { status: 'FAILED', processedAt: expect.any(Date), error: expect.any(String) },
        });
      });

      it('is a no-op when the normalized event is missing a session id', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_1',
          type: 'checkout.completed',
          userId: 'user-1',
          // providerSessionId ausente — nunca deveria acontecer com um provider real, mas a
          // interface o declara opcional; o handler deve simplesmente não fazer nada.
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-1' });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.checkoutSession.findUnique).not.toHaveBeenCalled();
        expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
          where: { id: 'pe-1' },
          data: { status: 'PROCESSED', processedAt: expect.any(Date) },
        });
      });

      it('activates a non-family plan without a coupon and without touching family group or redemption', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_2',
          type: 'checkout.completed',
          userId: 'user-1',
          providerSessionId: 'cs_2',
          periodEnd: new Date('2026-03-01T00:00:00.000Z'),
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-2' });
        (prisma.checkoutSession.findUnique as jest.Mock).mockResolvedValue({
          id: 'checkout-2',
          planId: 'plan-pro',
          couponCode: null,
          discountAmount: null,
          plan: { type: PlanType.PRO },
        });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ hadTrial: true, status: 'ACTIVE' });
        (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
        (prisma.checkoutSession.update as jest.Mock).mockResolvedValue({});
        (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.PRO });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(billingService.ensureFamilyGroup).not.toHaveBeenCalled();
        expect(prisma.coupon.findUnique).not.toHaveBeenCalled();
        expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(expect.objectContaining({
          create: expect.objectContaining({ hadTrial: true, currentPeriodEnd: new Date('2026-03-01T00:00:00.000Z') }),
        }));
      });

      it('does not redeem a coupon code that no longer resolves to a coupon', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_3',
          type: 'checkout.completed',
          userId: 'user-1',
          providerSessionId: 'cs_3',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-3' });
        (prisma.checkoutSession.findUnique as jest.Mock).mockResolvedValue({
          id: 'checkout-3',
          planId: 'plan-pro',
          couponCode: 'GONE',
          discountAmount: null,
          plan: { type: PlanType.PRO },
        });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
        (prisma.checkoutSession.update as jest.Mock).mockResolvedValue({});
        (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(null);
        (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.PRO });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.couponRedemption.create).not.toHaveBeenCalled();
      });

      it('does not double-redeem a coupon the user already redeemed', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_4',
          type: 'checkout.completed',
          userId: 'user-1',
          providerSessionId: 'cs_4',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-4' });
        (prisma.checkoutSession.findUnique as jest.Mock).mockResolvedValue({
          id: 'checkout-4',
          planId: 'plan-pro',
          couponCode: 'SAVE20',
          discountAmount: { valueOf: () => 5.98 },
          plan: { type: PlanType.PRO },
        });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
        (prisma.checkoutSession.update as jest.Mock).mockResolvedValue({});
        (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({ id: 'coupon-1', promotionId: 'promotion-1' });
        (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue({ id: 'already-redeemed' });
        (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.PRO });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.couponRedemption.create).not.toHaveBeenCalled();
        expect(prisma.coupon.updateMany).not.toHaveBeenCalled();
      });

      // BIL-06: com maxUses=1, N contas abrem checkout antes do primeiro pagamento; o webhook não
      // pode gastar além do limite.
      it.each([
        ['o cupom', { coupon: { count: 0 }, promotion: { count: 1 } }],
        ['a promoção', { coupon: { count: 1 }, promotion: { count: 0 } }],
      ])('não registra o resgate quando %s já está esgotado, mas conclui a assinatura', async (_label, claims) => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_5',
          type: 'checkout.completed',
          userId: 'user-1',
          providerSessionId: 'cs_5',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-5' });
        (prisma.checkoutSession.findUnique as jest.Mock).mockResolvedValue({
          id: 'checkout-5',
          planId: 'plan-pro',
          couponCode: 'SAVE20',
          discountAmount: { valueOf: () => 5.98 },
          plan: { type: PlanType.PRO },
        });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
        (prisma.checkoutSession.update as jest.Mock).mockResolvedValue({});
        (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({ id: 'coupon-1', promotionId: 'promotion-1' });
        (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.coupon.updateMany as jest.Mock).mockResolvedValue(claims.coupon);
        (prisma.promotion.updateMany as jest.Mock).mockResolvedValue(claims.promotion);
        (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.PRO });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(fakeLogger.warn).toHaveBeenCalledWith(
          expect.objectContaining({ couponId: 'coupon-1', userId: 'user-1' }),
          expect.stringContaining('esgotado'),
        );
        expect(billingService.notifyOwnerAndFamily).toHaveBeenCalledWith('user-1');
      });
    });

    describe('invoice.paid', () => {
      it('records the invoice, refreshes the period and emails a receipt', async () => {
        const periodStart = new Date('2026-01-01T00:00:00.000Z');
        const periodEnd = new Date('2026-02-01T00:00:00.000Z');
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_2',
          type: 'invoice.paid',
          userId: 'user-1',
          invoice: {
            providerInvoiceId: 'in_1',
            amount: 29.9,
            currency: 'BRL',
            hostedInvoiceUrl: 'https://invoice.test/in_1',
            periodStart,
            periodEnd,
          },
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-2' });
        (prisma.invoice.upsert as jest.Mock).mockResolvedValue({});
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ id: 'sub-1' });
        (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        // upsert: a retentativa de um evento que falhou depois de gravar a fatura não pode bater na unique (BIL-02).
        expect(prisma.invoice.upsert).toHaveBeenCalledWith({
          where: { providerInvoiceId: 'in_1' },
          create: expect.objectContaining({ userId: 'user-1', providerInvoiceId: 'in_1', status: 'PAID' }),
          update: {},
        });
        expect(prisma.userSubscription.update).toHaveBeenCalledWith({
          where: { userId: 'user-1' },
          data: { status: SubscriptionStatus.ACTIVE, currentPeriodEnd: periodEnd },
        });
        expect(notifyUser).toHaveBeenCalledWith('user-1', expect.objectContaining({
          templateKey: 'payment-confirmed',
          idempotencyKey: 'payment-confirmed:in_1',
        }));
      });

      it('records the invoice without touching the subscription when none exists locally yet', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_5',
          type: 'invoice.paid',
          userId: 'user-1',
          invoice: {
            providerInvoiceId: 'in_2',
            amount: 29.9,
            currency: 'BRL',
            periodStart: new Date('2026-01-01T00:00:00.000Z'),
            periodEnd: new Date('2026-02-01T00:00:00.000Z'),
          },
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-5' });
        (prisma.invoice.upsert as jest.Mock).mockResolvedValue({});
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.userSubscription.update).not.toHaveBeenCalled();
        // notifyUser ainda dispara (resolve o usuário/canais sozinho, com fallback silencioso
        // caso o usuário não exista no auth-service — coberto em notify-user.test.ts).
        expect(notifyUser).toHaveBeenCalledWith('user-1', expect.objectContaining({
          templateKey: 'payment-confirmed',
          idempotencyKey: 'payment-confirmed:in_2',
        }));
      });

      it('records the invoice but does not touch the row or e-mail when it is for an old, already-replaced subscription (M2)', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_11',
          type: 'invoice.paid',
          userId: 'user-1',
          providerSubscriptionId: 'sub_old',
          invoice: {
            providerInvoiceId: 'in_3',
            amount: 29.9,
            currency: 'BRL',
            periodStart: new Date('2026-01-01T00:00:00.000Z'),
            periodEnd: new Date('2026-02-01T00:00:00.000Z'),
          },
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-11' });
        (prisma.invoice.upsert as jest.Mock).mockResolvedValue({});
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: 'sub_new' });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.invoice.upsert).toHaveBeenCalled();
        expect(prisma.userSubscription.update).not.toHaveBeenCalled();
        expect(notifyUser).not.toHaveBeenCalled();
        expect(fakeLogger.info).toHaveBeenCalledWith(
          {
            userId: 'user-1',
            eventProviderSubscriptionId: 'sub_old',
            currentProviderSubscriptionId: 'sub_new',
          },
          'invoice.paid ignorado: assinatura sub_old não é a atual',
        );
      });
    });

    describe('payment.failed', () => {
      it('marks the subscription PAST_DUE and emails the user', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_3',
          type: 'payment.failed',
          userId: 'user-1',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-3' });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ id: 'sub-1' });
        (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.userSubscription.update).toHaveBeenCalledWith({
          where: { userId: 'user-1' },
          data: { status: SubscriptionStatus.PAST_DUE },
        });
        expect(notifyUser).toHaveBeenCalledWith('user-1', expect.objectContaining({
          templateKey: 'payment-failed',
        }));
      });

      it('is a no-op locally when there is no subscription', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_6',
          type: 'payment.failed',
          userId: 'user-1',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-6' });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.userSubscription.update).not.toHaveBeenCalled();
        // notifyUser ainda dispara (resolve o usuário/canais sozinho, com fallback silencioso
        // caso o usuário não exista no auth-service — coberto em notify-user.test.ts).
        expect(notifyUser).toHaveBeenCalledWith('user-1', expect.objectContaining({
          templateKey: 'payment-failed',
        }));
      });

      it('does not touch the row or e-mail when the failed payment is for an old, already-replaced subscription (M2)', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_12',
          type: 'payment.failed',
          userId: 'user-1',
          providerSubscriptionId: 'sub_old',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-12' });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: 'sub_new' });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.userSubscription.update).not.toHaveBeenCalled();
        expect(notifyUser).not.toHaveBeenCalled();
        expect(fakeLogger.info).toHaveBeenCalledWith(
          {
            userId: 'user-1',
            eventProviderSubscriptionId: 'sub_old',
            currentProviderSubscriptionId: 'sub_new',
          },
          'payment.failed ignorado: assinatura sub_old não é a atual',
        );
      });
    });

    describe('subscription.canceled', () => {
      it('downgrades the user to FREE and propagates the plan update to the family group (sem providerSubscriptionId no evento)', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_4',
          type: 'subscription.canceled',
          userId: 'user-1',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-4' });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: 'sub_current' });
        (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free', type: PlanType.FREE });
        (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.userSubscription.update).toHaveBeenCalledWith({
          where: { userId: 'user-1' },
          data: expect.objectContaining({ planId: 'plan-free', status: SubscriptionStatus.ACTIVE, providerSubscriptionId: null }),
        });
        expect(billingService.notifyOwnerAndFamily).toHaveBeenCalledWith('user-1');
      });

      it('downgrades the user when the event providerSubscriptionId matches the current subscription', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_8',
          type: 'subscription.canceled',
          userId: 'user-1',
          providerSubscriptionId: 'sub_new',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-8' });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: 'sub_new' });
        (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free', type: PlanType.FREE });
        (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.userSubscription.update).toHaveBeenCalledWith({
          where: { userId: 'user-1' },
          data: expect.objectContaining({ planId: 'plan-free', status: SubscriptionStatus.ACTIVE, providerSubscriptionId: null }),
        });
        expect(billingService.notifyOwnerAndFamily).toHaveBeenCalledWith('user-1');
      });

      it('does not downgrade when the canceled subscription is an old one the user already replaced (C6.1)', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_9',
          type: 'subscription.canceled',
          userId: 'user-1',
          providerSubscriptionId: 'sub_old',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-9' });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: 'sub_new' });

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.plan.findUnique).not.toHaveBeenCalled();
        expect(prisma.userSubscription.update).not.toHaveBeenCalled();
        expect(billingService.notifyOwnerAndFamily).not.toHaveBeenCalled();
        expect(prisma.paymentEvent.update).toHaveBeenCalledWith({
          where: { id: 'pe-9' },
          data: { status: 'PROCESSED', processedAt: expect.any(Date) },
        });
        expect(createServiceLogger).toHaveBeenCalledWith('PaymentService');
        expect(fakeLogger.info).toHaveBeenCalledWith(
          {
            userId: 'user-1',
            canceledProviderSubscriptionId: 'sub_old',
            currentProviderSubscriptionId: 'sub_new',
          },
          'subscription.canceled ignorado: assinatura sub_old não é a atual',
        );
      });

      it('is a no-op when the local subscription row does not exist', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_10',
          type: 'subscription.canceled',
          userId: 'user-1',
          providerSubscriptionId: 'sub_old',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-10' });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.plan.findUnique).not.toHaveBeenCalled();
        expect(prisma.userSubscription.update).not.toHaveBeenCalled();
        expect(billingService.notifyOwnerAndFamily).not.toHaveBeenCalled();
      });

      it('is a no-op when the FREE plan is not seeded (defensive — should not happen)', async () => {
        fakeProvider.verifyAndParseWebhook.mockResolvedValue({
          providerEventId: 'evt_7',
          type: 'subscription.canceled',
          userId: 'user-1',
        });
        (prisma.paymentEvent.create as jest.Mock).mockResolvedValue({ id: 'pe-7' });
        (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({ providerSubscriptionId: null });
        (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

        await expect(service.handleWebhook('{}', {})).resolves.toEqual({ statusCode: 200 });

        expect(prisma.userSubscription.update).not.toHaveBeenCalled();
        expect(billingService.notifyOwnerAndFamily).not.toHaveBeenCalled();
      });
    });
  });
});
