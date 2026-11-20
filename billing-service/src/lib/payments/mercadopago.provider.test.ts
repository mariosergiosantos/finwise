import { createHmac } from 'node:crypto';

jest.mock('../../config/env', () => ({
  env: {
    PAYMENT_API_BASE_URL: 'https://api.mercadopago.test',
    PAYMENT_API_KEY: 'APP_USR-test-token',
    PAYMENT_WEBHOOK_SECRET: 'mp-webhook-secret',
  },
}));

import { MercadoPagoProvider } from './mercadopago.provider';
import { ReactivationNotSupportedError, SubscriptionNotFoundError } from './payment-provider.interface';

function signNotification(dataId: string, requestId: string, ts: number, secret = 'mp-webhook-secret'): string {
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const signature = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${signature}`;
}

describe('MercadoPagoProvider', () => {
  const provider = new MercadoPagoProvider();
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
  });

  describe('createCheckoutSession', () => {
    it('creates a preapproval and returns its init_point as the checkout url', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ id: 'preapproval-1', init_point: 'https://mp.test/checkout/preapproval-1' }),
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

      expect(result).toEqual({ providerSessionId: 'preapproval-1', checkoutUrl: 'https://mp.test/checkout/preapproval-1' });

      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe('https://api.mercadopago.test/preapproval');
      const body = JSON.parse(init.body);
      expect(body.external_reference).toBe('user-1');
      expect(body.auto_recurring).toEqual({
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: 29.9,
        currency_id: 'BRL',
      });
    });

    it('throws when Mercado Pago returns a non-ok response', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 400 });

      await expect(provider.createCheckoutSession({
        userId: 'user-1',
        userEmail: 'user@example.com',
        planType: 'PRO',
        planName: 'Pro',
        amount: 29.9,
        currency: 'BRL',
        successUrl: 'https://app.test/success',
        cancelUrl: 'https://app.test/cancel',
      })).rejects.toThrow('Mercado Pago preapproval creation failed with status 400');
    });
  });

  describe('verifyAndParseWebhook', () => {
    it('returns null when signature headers are missing', async () => {
      const rawBody = JSON.stringify({ type: 'subscription_preapproval', data: { id: 'pre-1' } });
      await expect(provider.verifyAndParseWebhook(rawBody, {})).resolves.toBeNull();
    });

    it('returns null when the signature does not match', async () => {
      const rawBody = JSON.stringify({ type: 'subscription_preapproval', data: { id: 'pre-1' } });
      const headers = {
        'x-signature': signNotification('pre-1', 'req-1', Math.floor(Date.now() / 1000), 'wrong-secret'),
        'x-request-id': 'req-1',
      };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toBeNull();
    });

    it('returns null when the notification body is not valid JSON', async () => {
      const rawBody = '{not-json';
      const ts = Math.floor(Date.now() / 1000);
      // A assinatura não pode ser calculada sobre um data.id inexistente, então isso já
      // cai no catch do JSON.parse antes mesmo de chegar na verificação de assinatura.
      const headers = { 'x-signature': `ts=${ts},v1=deadbeef`, 'x-request-id': 'req-1' };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toBeNull();
    });

    it('treats a preapproval/payment fetch failure as a thrown error', async () => {
      const rawBody = JSON.stringify({ type: 'subscription_preapproval', data: { id: 'pre-1' } });
      const ts = Math.floor(Date.now() / 1000);
      const headers = { 'x-signature': signNotification('pre-1', 'req-1', ts), 'x-request-id': 'req-1' };

      fetchMock.mockResolvedValue({ ok: false, status: 404 });

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).rejects.toThrow(
        'Mercado Pago resource fetch failed with status 404 (/preapproval/pre-1)',
      );
    });

    it('treats a pending payment status as unknown', async () => {
      const rawBody = JSON.stringify({ type: 'payment', data: { id: 'pay-3' } });
      const ts = Math.floor(Date.now() / 1000);
      const headers = { 'x-signature': signNotification('pay-3', 'req-1', ts), 'x-request-id': 'req-1' };

      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 997,
          status: 'in_process',
          external_reference: 'user-1',
          transaction_amount: 29.9,
          currency_id: 'BRL',
          date_approved: null,
        }),
      });

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'payment:997:in_process',
        type: 'unknown',
      });
    });

    it('resolves an authorized preapproval as checkout.completed by fetching the resource', async () => {
      const rawBody = JSON.stringify({ type: 'subscription_preapproval', data: { id: 'pre-1' } });
      const ts = Math.floor(Date.now() / 1000);
      const headers = { 'x-signature': signNotification('pre-1', 'req-1', ts), 'x-request-id': 'req-1' };

      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ id: 'pre-1', status: 'authorized', external_reference: 'user-1', payer_id: 555 }),
      });

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'preapproval:pre-1:authorized',
        type: 'checkout.completed',
        userId: 'user-1',
        providerSessionId: 'pre-1',
        providerCustomerId: '555',
        providerSubscriptionId: 'pre-1',
      });

      expect(String(fetchMock.mock.calls[0][0])).toBe('https://api.mercadopago.test/preapproval/pre-1');
    });

    it('resolves a cancelled preapproval as subscription.canceled', async () => {
      const rawBody = JSON.stringify({ type: 'subscription_preapproval', data: { id: 'pre-1' } });
      const ts = Math.floor(Date.now() / 1000);
      const headers = { 'x-signature': signNotification('pre-1', 'req-1', ts), 'x-request-id': 'req-1' };

      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ id: 'pre-1', status: 'cancelled', external_reference: 'user-1', payer_id: 555 }),
      });

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'preapproval:pre-1:cancelled',
        type: 'subscription.canceled',
        userId: 'user-1',
        providerSubscriptionId: 'pre-1',
      });
    });

    it('treats a pending preapproval status as unknown', async () => {
      const rawBody = JSON.stringify({ type: 'subscription_preapproval', data: { id: 'pre-1' } });
      const ts = Math.floor(Date.now() / 1000);
      const headers = { 'x-signature': signNotification('pre-1', 'req-1', ts), 'x-request-id': 'req-1' };

      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ id: 'pre-1', status: 'pending', external_reference: 'user-1', payer_id: 555 }),
      });

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'preapproval:pre-1:pending',
        type: 'unknown',
      });
    });

    it('resolves an approved payment as invoice.paid', async () => {
      const rawBody = JSON.stringify({ type: 'payment', data: { id: 'pay-1' } });
      const ts = Math.floor(Date.now() / 1000);
      const headers = { 'x-signature': signNotification('pay-1', 'req-1', ts), 'x-request-id': 'req-1' };

      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 999,
          status: 'approved',
          external_reference: 'user-1',
          transaction_amount: 29.9,
          currency_id: 'BRL',
          date_approved: '2026-01-15T10:00:00.000Z',
        }),
      });

      const event = await provider.verifyAndParseWebhook(rawBody, headers);
      expect(event).toMatchObject({
        providerEventId: 'payment:999:approved',
        type: 'invoice.paid',
        userId: 'user-1',
        invoice: {
          providerInvoiceId: '999',
          amount: 29.9,
          currency: 'BRL',
        },
      });
      expect(String(fetchMock.mock.calls[0][0])).toBe('https://api.mercadopago.test/v1/payments/pay-1');
    });

    it('resolves a rejected payment as payment.failed', async () => {
      const rawBody = JSON.stringify({ type: 'payment', data: { id: 'pay-2' } });
      const ts = Math.floor(Date.now() / 1000);
      const headers = { 'x-signature': signNotification('pay-2', 'req-1', ts), 'x-request-id': 'req-1' };

      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 998,
          status: 'rejected',
          external_reference: 'user-1',
          transaction_amount: 29.9,
          currency_id: 'BRL',
          date_approved: null,
        }),
      });

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'payment:998:rejected',
        type: 'payment.failed',
        userId: 'user-1',
      });
    });

    it('treats an unmapped notification type as unknown without fetching a resource', async () => {
      const rawBody = JSON.stringify({ type: 'merchant_order', data: { id: 'mo-1' } });
      const ts = Math.floor(Date.now() / 1000);
      const headers = { 'x-signature': signNotification('mo-1', 'req-1', ts), 'x-request-id': 'req-1' };

      await expect(provider.verifyAndParseWebhook(rawBody, headers)).resolves.toEqual({
        providerEventId: 'merchant_order:mo-1',
        type: 'unknown',
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('resumeSubscription', () => {
    // O preapproval cancelado nao volta: nao ha "desfazer" (diferente do Stripe, que so agenda o fim do periodo).
    it('is not supported: a cancelled preapproval cannot be resumed', async () => {
      await expect(provider.resumeSubscription('pre-1')).rejects.toThrow(ReactivationNotSupportedError);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('cancelSubscription', () => {
    it('sets the preapproval status to cancelled', async () => {
      fetchMock.mockResolvedValue({ ok: true });

      await provider.cancelSubscription('pre-1', false);

      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe('https://api.mercadopago.test/preapproval/pre-1');
      expect(init.method).toBe('PUT');
      expect(JSON.parse(init.body)).toEqual({ status: 'cancelled' });
    });

    it('throws when Mercado Pago rejects the cancellation', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 500 });

      await expect(provider.cancelSubscription('missing', false)).rejects.toThrow(
        'Mercado Pago subscription cancellation failed with status 500',
      );
    });

    it('throws SubscriptionNotFoundError when Mercado Pago reports the subscription no longer exists', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 404 });

      await expect(provider.cancelSubscription('missing', false)).rejects.toThrow(
        SubscriptionNotFoundError,
      );
    });
  });
});
