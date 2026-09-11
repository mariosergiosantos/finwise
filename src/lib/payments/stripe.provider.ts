import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env';
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentProvider,
  PaymentWebhookEvent,
} from './payment-provider.interface';

const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

function toFormBody(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

function safeEqualHex(expectedHex: string, providedHex: string): boolean {
  const expected = Buffer.from(expectedHex, 'hex');
  const provided = Buffer.from(providedHex, 'hex');
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

/**
 * Extrai o userId de um evento Stripe. Prioriza `client_reference_id` (setado no checkout,
 * disponível em `checkout.session.completed`); para eventos de fatura/assinatura
 * subsequentes, usa `metadata.userId` — copiado automaticamente pelo Stripe do
 * `subscription_data.metadata` enviado na criação do checkout.
 */
function extractUserId(object: Record<string, unknown>): string | undefined {
  if (typeof object.client_reference_id === 'string') return object.client_reference_id;
  const metadata = object.metadata as Record<string, unknown> | undefined;
  if (metadata && typeof metadata.userId === 'string') return metadata.userId;
  return undefined;
}

export class StripeProvider implements PaymentProvider {
  readonly name = 'stripe' as const;

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const body = toFormBody({
      mode: 'subscription',
      client_reference_id: input.userId,
      customer_email: input.userEmail,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      'line_items[0][price_data][currency]': input.currency.toLowerCase(),
      'line_items[0][price_data][product_data][name]': input.planName,
      'line_items[0][price_data][unit_amount]': String(Math.round(input.amount * 100)),
      'line_items[0][price_data][recurring][interval]': 'month',
      'line_items[0][quantity]': '1',
      'subscription_data[metadata][userId]': input.userId,
      'subscription_data[metadata][planType]': input.planType,
      'metadata[userId]': input.userId,
      'metadata[planType]': input.planType,
    });

    const response = await fetch(new URL('/v1/checkout/sessions', env.PAYMENT_API_BASE_URL), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.PAYMENT_API_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`Stripe checkout session creation failed with status ${response.status}`);
    }

    const session = (await response.json()) as { id: string; url: string };
    return { providerSessionId: session.id, checkoutUrl: session.url };
  }

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Record<string, string | undefined>,
  ): Promise<PaymentWebhookEvent | null> {
    const signatureHeader = headers['stripe-signature'];
    if (!signatureHeader) return null;

    const parts = Object.fromEntries(
      signatureHeader.split(',').map((entry) => {
        const [key, value] = entry.split('=');
        return [key, value];
      }),
    );

    const timestamp = parts.t;
    const providedSignature = parts.v1;
    if (!timestamp || !providedSignature) return null;

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSeconds - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) return null;

    const expectedSignature = createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');

    if (!safeEqualHex(expectedSignature, providedSignature)) return null;

    let event: { id: string; type: string; data: { object: Record<string, unknown> } };
    try {
      event = JSON.parse(rawBody);
    } catch {
      return null;
    }

    const object = event.data.object;
    const userId = extractUserId(object);

    switch (event.type) {
      case 'checkout.session.completed':
        return {
          providerEventId: event.id,
          type: 'checkout.completed',
          userId,
          providerSessionId: typeof object.id === 'string' ? object.id : undefined,
          providerCustomerId: typeof object.customer === 'string' ? object.customer : undefined,
          providerSubscriptionId: typeof object.subscription === 'string' ? object.subscription : undefined,
        };

      case 'invoice.paid': {
        if (!userId) return { providerEventId: event.id, type: 'unknown' };
        const periodStart = new Date(Number(object.period_start) * 1000);
        const periodEnd = new Date(Number(object.period_end) * 1000);
        return {
          providerEventId: event.id,
          type: 'invoice.paid',
          userId,
          providerCustomerId: typeof object.customer === 'string' ? object.customer : undefined,
          providerSubscriptionId: typeof object.subscription === 'string' ? object.subscription : undefined,
          periodEnd,
          invoice: {
            providerInvoiceId: String(object.id),
            amount: Number(object.amount_paid) / 100,
            currency: String(object.currency).toUpperCase(),
            hostedInvoiceUrl: typeof object.hosted_invoice_url === 'string' ? object.hosted_invoice_url : undefined,
            periodStart,
            periodEnd,
          },
        };
      }

      case 'invoice.payment_failed':
        if (!userId) return { providerEventId: event.id, type: 'unknown' };
        return {
          providerEventId: event.id,
          type: 'payment.failed',
          userId,
          providerSubscriptionId: typeof object.subscription === 'string' ? object.subscription : undefined,
        };

      case 'customer.subscription.deleted':
        if (!userId) return { providerEventId: event.id, type: 'unknown' };
        return {
          providerEventId: event.id,
          type: 'subscription.canceled',
          userId,
          providerSubscriptionId: typeof object.id === 'string' ? object.id : undefined,
        };

      default:
        return { providerEventId: event.id, type: 'unknown' };
    }
  }

  async cancelSubscription(providerSubscriptionId: string, atPeriodEnd: boolean): Promise<void> {
    const body = atPeriodEnd
      ? toFormBody({ cancel_at_period_end: 'true' })
      : '';
    const path = atPeriodEnd
      ? `/v1/subscriptions/${providerSubscriptionId}`
      : `/v1/subscriptions/${providerSubscriptionId}`;
    const method = atPeriodEnd ? 'POST' : 'DELETE';

    const response = await fetch(new URL(path, env.PAYMENT_API_BASE_URL), {
      method,
      headers: {
        Authorization: `Bearer ${env.PAYMENT_API_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: method === 'POST' ? body : undefined,
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`Stripe subscription cancellation failed with status ${response.status}`);
    }
  }
}
