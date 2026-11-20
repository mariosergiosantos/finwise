import { createHmac } from 'node:crypto';

jest.mock('../../config/env', () => ({
  env: {
    PAYMENT_API_BASE_URL: 'https://api.stripe.test',
    PAYMENT_API_KEY: 'sk_test_123',
    PAYMENT_WEBHOOK_SECRET: 'whsec_test_secret',
  },
}));

import { StripeProvider } from './stripe.provider';
import { SubscriptionNotFoundError } from './payment-provider.interface';

function signPayload(rawBody: string, timestamp: number, secret = 'whsec_test_secret'): string {
  const signature = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

describe('StripeProvider', () => {
  const provider = new StripeProvider();
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
  });

  describe('createCheckoutSession', () => {
    it('posts a form-encoded subscription checkout session and returns its url', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ id: 'cs_test_1', url: 'https://checkout.stripe.test/pay/cs_test_1' }),
      });

      const result = await provider.createCheckoutSession({
        userId: 'user-1',
        userEmail: 'user@example.com',
        planType: 'PRO',
        planName: 'Pro',
        amount: 29.9,
        currency: 'BRL',
        successUrl: 'https://app.test/settings?checkout=success',
        cancelUrl: 'https://app.test/settings?checkout=cancel',
      });

      expect(result).toEqual({ providerSessionId: 'cs_test_1', checkoutUrl: 'https://checkout.stripe.test/pay/cs_test_1' });

      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe('https://api.stripe.test/v1/checkout/sessions');
      expect(init.headers.Authorization).toBe('Bearer sk_test_123');
      expect(init.body).toContain('client_reference_id=user-1');
      expect(init.body).toContain('line_items%5B0%5D%5Bprice_data%5D%5Bunit_amount%5D=2990');
      expect(init.body).toContain('subscription_data%5Bmetadata%5D%5BuserId%5D=user-1');
    });

    it('throws when Stripe returns a non-ok response', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 402 });

      await expect(provider.createCheckoutSession({
        userId: 'user-1',
        userEmail: 'user@example.com',
        planType: 'PRO',
        planName: 'Pro',
        amount: 29.9,
        currency: 'BRL',
        successUrl: 'https://app.test/success',
        cancelUrl: 'https://app.test/cancel',
      })).rejects.toThrow('Stripe checkout session creation failed with status 402');
    });
  });

  describe('verifyAndParseWebhook', () => {
    it('returns null when the stripe-signature header is missing', async () => {
      await expect(provider.verifyAndParseWebhook('{}', {})).resolves.toBeNull();
    });

    it('returns null when the signature does not match', async () => {
      const rawBody = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: {} } });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000), 'wrong-secret') };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toBeNull();
    });

    it('returns null when the body is not valid JSON despite a valid signature', async () => {
      const rawBody = '{not-json';
      const timestamp = Math.floor(Date.now() / 1000);
      const headers = { 'stripe-signature': signPayload(rawBody, timestamp) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toBeNull();
    });

    it('returns null when the signature timestamp is outside the tolerance window', async () => {
      const rawBody = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: {} } });
      const staleTimestamp = Math.floor(Date.now() / 1000) - 3600;
      const headers = { 'stripe-signature': signPayload(rawBody, staleTimestamp) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toBeNull();
    });

    it('normalizes checkout.session.completed', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_1',
        type: 'checkout.session.completed',
        data: { object: { id: 'cs_test_1', client_reference_id: 'user-1', customer: 'cus_1', subscription: 'sub_1' } },
      });
      const timestamp = Math.floor(Date.now() / 1000);
      const headers = { 'stripe-signature': signPayload(rawBody, timestamp) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_1',
        type: 'checkout.completed',
        userId: 'user-1',
        providerSessionId: 'cs_test_1',
        providerCustomerId: 'cus_1',
        providerSubscriptionId: 'sub_1',
      });
    });

    it('normalizes invoice.paid with amount converted from cents and dates from unix seconds', async () => {
      const periodStart = 1_700_000_000;
      const periodEnd = 1_702_592_000;
      const rawBody = JSON.stringify({
        id: 'evt_2',
        type: 'invoice.paid',
        data: {
          object: {
            id: 'in_1',
            customer: 'cus_1',
            subscription: 'sub_1',
            amount_paid: 2990,
            currency: 'brl',
            hosted_invoice_url: 'https://invoice.stripe.test/in_1',
            period_start: periodStart,
            period_end: periodEnd,
            metadata: { userId: 'user-1' },
          },
        },
      });
      const timestamp = Math.floor(Date.now() / 1000);
      const headers = { 'stripe-signature': signPayload(rawBody, timestamp) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_2',
        type: 'invoice.paid',
        userId: 'user-1',
        providerCustomerId: 'cus_1',
        providerSubscriptionId: 'sub_1',
        periodEnd: new Date(periodEnd * 1000),
        invoice: {
          providerInvoiceId: 'in_1',
          amount: 29.9,
          currency: 'BRL',
          hostedInvoiceUrl: 'https://invoice.stripe.test/in_1',
          periodStart: new Date(periodStart * 1000),
          periodEnd: new Date(periodEnd * 1000),
        },
      });
    });

    it('treats invoice.paid without a resolvable userId as unknown', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_3',
        type: 'invoice.paid',
        data: { object: { id: 'in_2', amount_paid: 100, currency: 'brl', period_start: 1, period_end: 2 } },
      });
      const timestamp = Math.floor(Date.now() / 1000);
      const headers = { 'stripe-signature': signPayload(rawBody, timestamp) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_3',
        type: 'unknown',
      });
    });

    it('normalizes invoice.payment_failed', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_4',
        type: 'invoice.payment_failed',
        data: { object: { subscription: 'sub_1', metadata: { userId: 'user-1' } } },
      });
      const timestamp = Math.floor(Date.now() / 1000);
      const headers = { 'stripe-signature': signPayload(rawBody, timestamp) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_4',
        type: 'payment.failed',
        userId: 'user-1',
        providerSubscriptionId: 'sub_1',
      });
    });

    it('normalizes customer.subscription.deleted', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_5',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_1', metadata: { userId: 'user-1' } } },
      });
      const timestamp = Math.floor(Date.now() / 1000);
      const headers = { 'stripe-signature': signPayload(rawBody, timestamp) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_5',
        type: 'subscription.canceled',
        userId: 'user-1',
        providerSubscriptionId: 'sub_1',
      });
    });

    it('normalizes events missing optional Stripe fields (customer, subscription, hosted_invoice_url) as undefined', async () => {
      const checkoutBody = JSON.stringify({
        id: 'evt_7',
        type: 'checkout.session.completed',
        data: { object: { id: 'cs_test_2', client_reference_id: 'user-1' } },
      });
      const checkoutTs = Math.floor(Date.now() / 1000);
      await expect(provider.verifyAndParseWebhook(checkoutBody, { 'stripe-signature': signPayload(checkoutBody, checkoutTs) }))
        .resolves.toEqual({
          providerEventId: 'evt_7',
          type: 'checkout.completed',
          userId: 'user-1',
          providerSessionId: 'cs_test_2',
          providerCustomerId: undefined,
          providerSubscriptionId: undefined,
        });

      const invoiceBody = JSON.stringify({
        id: 'evt_8',
        type: 'invoice.paid',
        data: {
          object: {
            id: 'in_2',
            amount_paid: 100,
            currency: 'brl',
            period_start: 1,
            period_end: 2,
            metadata: { userId: 'user-1' },
          },
        },
      });
      const invoiceTs = Math.floor(Date.now() / 1000);
      const invoiceEvent = await provider.verifyAndParseWebhook(invoiceBody, { 'stripe-signature': signPayload(invoiceBody, invoiceTs) });
      expect(invoiceEvent).toMatchObject({ providerCustomerId: undefined, providerSubscriptionId: undefined, invoice: { hostedInvoiceUrl: undefined } });

      const failedBody = JSON.stringify({
        id: 'evt_9',
        type: 'invoice.payment_failed',
        data: { object: { metadata: { userId: 'user-1' } } },
      });
      const failedTs = Math.floor(Date.now() / 1000);
      await expect(provider.verifyAndParseWebhook(failedBody, { 'stripe-signature': signPayload(failedBody, failedTs) }))
        .resolves.toEqual({ providerEventId: 'evt_9', type: 'payment.failed', userId: 'user-1', providerSubscriptionId: undefined });

      const canceledBody = JSON.stringify({
        id: 'evt_10',
        type: 'customer.subscription.deleted',
        data: { object: { metadata: { userId: 'user-1' } } },
      });
      const canceledTs = Math.floor(Date.now() / 1000);
      await expect(provider.verifyAndParseWebhook(canceledBody, { 'stripe-signature': signPayload(canceledBody, canceledTs) }))
        .resolves.toEqual({ providerEventId: 'evt_10', type: 'subscription.canceled', userId: 'user-1', providerSubscriptionId: undefined });
    });

    it('normalizes invoice.paid in the current Stripe API shape (parent.subscription_details)', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_basil_1',
        type: 'invoice.paid',
        data: {
          object: {
            id: 'in_basil_1',
            customer: 'cus_1',
            amount_paid: 2990,
            currency: 'brl',
            hosted_invoice_url: 'https://invoice.stripe.test/in_basil_1',
            period_start: 1_700_000_000,
            period_end: 1_702_592_000,
            metadata: {},
            parent: {
              type: 'subscription_details',
              subscription_details: { subscription: 'sub_basil_1', metadata: { userId: 'user-1', planType: 'PRO' } },
            },
          },
        },
      });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toMatchObject({
        providerEventId: 'evt_basil_1',
        type: 'invoice.paid',
        userId: 'user-1',
        providerCustomerId: 'cus_1',
        providerSubscriptionId: 'sub_basil_1',
        invoice: { providerInvoiceId: 'in_basil_1', amount: 29.9, currency: 'BRL' },
      });
    });

    it('reads the userId from the legacy top-level subscription_details of an invoice', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_legacy_1',
        type: 'invoice.payment_failed',
        data: {
          object: {
            subscription: 'sub_legacy_1',
            metadata: {},
            subscription_details: { metadata: { userId: 'user-1' } },
          },
        },
      });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_legacy_1',
        type: 'payment.failed',
        userId: 'user-1',
        providerSubscriptionId: 'sub_legacy_1',
      });
    });

    it('keeps invoice.paid without userId when the subscription id is present', async () => {
      const periodStart = 1_700_000_000;
      const periodEnd = 1_702_592_000;
      const rawBody = JSON.stringify({
        id: 'evt_orphan_paid_1',
        type: 'invoice.paid',
        data: {
          object: {
            id: 'in_orphan_paid_1',
            amount_paid: 990,
            currency: 'brl',
            period_start: periodStart,
            period_end: periodEnd,
            metadata: {},
            parent: {
              type: 'subscription_details',
              subscription_details: { subscription: 'sub_orphan_paid_1', metadata: {} },
            },
          },
        },
      });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toMatchObject({
        providerEventId: 'evt_orphan_paid_1',
        type: 'invoice.paid',
        userId: undefined,
        providerSubscriptionId: 'sub_orphan_paid_1',
      });
    });

    it('keeps an invoice event without userId when the subscription id is present', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_orphan_1',
        type: 'invoice.payment_failed',
        data: {
          object: {
            metadata: {},
            parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_orphan_1', metadata: {} } },
          },
        },
      });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_orphan_1',
        type: 'payment.failed',
        userId: undefined,
        providerSubscriptionId: 'sub_orphan_1',
      });
    });

    it('keeps customer.subscription.deleted without userId when the subscription id is present', async () => {
      const rawBody = JSON.stringify({
        id: 'evt_orphan_2',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_orphan_2', metadata: {} } },
      });
      const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_orphan_2',
        type: 'subscription.canceled',
        userId: undefined,
        providerSubscriptionId: 'sub_orphan_2',
      });
    });

    it('treats invoice and subscription events with neither userId nor subscription id as unknown', async () => {
      for (const [id, type] of [['evt_none_1', 'invoice.payment_failed'], ['evt_none_2', 'customer.subscription.deleted']]) {
        const rawBody = JSON.stringify({ id, type, data: { object: { metadata: {} } } });
        const headers = { 'stripe-signature': signPayload(rawBody, Math.floor(Date.now() / 1000)) };

        await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
          providerEventId: id,
          type: 'unknown',
        });
      }
    });

    it('treats an unmapped event type as unknown but still signature-valid', async () => {
      const rawBody = JSON.stringify({ id: 'evt_6', type: 'customer.created', data: { object: {} } });
      const timestamp = Math.floor(Date.now() / 1000);
      const headers = { 'stripe-signature': signPayload(rawBody, timestamp) };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'evt_6',
        type: 'unknown',
      });
    });
  });

  describe('resumeSubscription', () => {
    it('clears the scheduled cancellation', async () => {
      fetchMock.mockResolvedValue({ ok: true });

      await provider.resumeSubscription('sub_1');

      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe('https://api.stripe.test/v1/subscriptions/sub_1');
      expect(init.method).toBe('POST');
      expect(init.body).toBe('cancel_at_period_end=false');
    });

    it('throws when Stripe rejects it', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 500 });

      await expect(provider.resumeSubscription('sub_1')).rejects.toThrow('Stripe subscription reactivation failed with status 500');
    });

    it('throws SubscriptionNotFoundError when the subscription no longer exists at Stripe', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ error: { code: 'resource_missing', type: 'invalid_request_error' } }),
      });

      await expect(provider.resumeSubscription('sub_gone')).rejects.toThrow(SubscriptionNotFoundError);
    });
  });

  describe('cancelSubscription', () => {
    it('schedules cancellation at period end', async () => {
      fetchMock.mockResolvedValue({ ok: true });

      await provider.cancelSubscription('sub_1', true);

      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe('https://api.stripe.test/v1/subscriptions/sub_1');
      expect(init.method).toBe('POST');
      expect(init.body).toBe('cancel_at_period_end=true');
    });

    it('cancels immediately', async () => {
      fetchMock.mockResolvedValue({ ok: true });

      await provider.cancelSubscription('sub_1', false);

      const [, init] = fetchMock.mock.calls[0];
      expect(init.method).toBe('DELETE');
    });

    it('throws when Stripe rejects the cancellation', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 500 });

      await expect(provider.cancelSubscription('sub_missing', false)).rejects.toThrow(
        'Stripe subscription cancellation failed with status 500',
      );
    });

    it('throws SubscriptionNotFoundError when Stripe reports resource_missing on a 404', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ error: { code: 'resource_missing', type: 'invalid_request_error' } }),
      });

      await expect(provider.cancelSubscription('sub_missing', false)).rejects.toThrow(
        SubscriptionNotFoundError,
      );
    });

    it('throws a generic error on a 404 whose body is not the resource_missing shape (C6.2)', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'not found by a misconfigured proxy' } }),
      });

      await expect(provider.cancelSubscription('sub_missing', false)).rejects.toThrow(
        'Stripe subscription cancellation failed with status 404',
      );
    });

    it('throws a generic error on a 404 with no JSON body at all (C6.2)', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 404 });

      await expect(provider.cancelSubscription('sub_missing', false)).rejects.toThrow(
        'Stripe subscription cancellation failed with status 404',
      );
    });
  });
});
