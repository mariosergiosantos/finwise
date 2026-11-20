import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env';
import {
  SubscriptionNotFoundError,
  type CreateCheckoutInput,
  type CreateCheckoutResult,
  type PaymentProvider,
  type PaymentWebhookEvent,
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

type StripeObject = Record<string, unknown>;

type StripeSubscriptionDetails = {
  subscription?: unknown;
  metadata?: { userId?: unknown } | null;
} | null;

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Um 404 do `PAYMENT_API_BASE_URL` mal configurado ou de um proxy no caminho também chega
 * como HTTP 404, sem ser o Stripe dizendo "essa assinatura não existe mais". Só tratamos
 * como "não encontrada" (e, por consequência, seguimos com o downgrade local) quando o
 * corpo é mesmo o formato de erro do Stripe: `{ "error": { "code": "resource_missing" } }`.
 */
async function isStripeResourceMissing(response: Response): Promise<boolean> {
  try {
    const body = (await response.json()) as { error?: { code?: unknown } } | null;
    return body?.error?.code === 'resource_missing';
  } catch {
    return false;
  }
}

/** `parent.subscription_details` das faturas na API do Stripe a partir de 2025-03-31 (basil). */
function parentSubscriptionDetails(object: StripeObject): StripeSubscriptionDetails | undefined {
  return (object.parent as { subscription_details?: StripeSubscriptionDetails } | null | undefined)
    ?.subscription_details;
}

/**
 * Extrai o userId de um evento Stripe, na ordem:
 * - `client_reference_id`: setado no checkout (`checkout.session.completed`);
 * - `metadata.userId`: assinatura (`customer.subscription.*`), copiado do
 *   `subscription_data.metadata` enviado na criação do checkout;
 * - `parent.subscription_details.metadata.userId`: faturas na API 2025-03-31 (basil) em
 *   diante, que não trazem mais a metadata da assinatura no topo;
 * - `subscription_details.metadata.userId`: faturas nas versões da API entre 2022 e 2025.
 * Sem nenhum deles, o `payment.service` ainda resolve o usuário pelo `providerSubscriptionId`.
 */
function extractUserId(object: StripeObject): string | undefined {
  const metadata = object.metadata as { userId?: unknown } | null | undefined;
  const legacyDetails = object.subscription_details as StripeSubscriptionDetails | undefined;
  return stringOrUndefined(object.client_reference_id)
    ?? stringOrUndefined(metadata?.userId)
    ?? stringOrUndefined(parentSubscriptionDetails(object)?.metadata?.userId)
    ?? stringOrUndefined(legacyDetails?.metadata?.userId);
}

/** Id da assinatura de uma fatura: `subscription` (API antiga) ou `parent.subscription_details.subscription` (basil). */
function extractInvoiceSubscriptionId(object: StripeObject): string | undefined {
  return stringOrUndefined(object.subscription)
    ?? stringOrUndefined(parentSubscriptionDetails(object)?.subscription);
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
    const unknownEvent: PaymentWebhookEvent = { providerEventId: event.id, type: 'unknown' };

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

      // Faturas e assinaturas: sem userId, o id da assinatura basta, e o payment.service
      // resolve o dono pelo banco. Só vira `unknown` quando faltam os dois.
      case 'invoice.paid': {
        const providerSubscriptionId = extractInvoiceSubscriptionId(object);
        if (!userId && !providerSubscriptionId) return unknownEvent;
        const periodStart = new Date(Number(object.period_start) * 1000);
        const periodEnd = new Date(Number(object.period_end) * 1000);
        return {
          providerEventId: event.id,
          type: 'invoice.paid',
          userId,
          providerCustomerId: typeof object.customer === 'string' ? object.customer : undefined,
          providerSubscriptionId,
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

      case 'invoice.payment_failed': {
        const providerSubscriptionId = extractInvoiceSubscriptionId(object);
        if (!userId && !providerSubscriptionId) return unknownEvent;
        return {
          providerEventId: event.id,
          type: 'payment.failed',
          userId,
          providerSubscriptionId,
        };
      }

      case 'customer.subscription.deleted': {
        const providerSubscriptionId = stringOrUndefined(object.id);
        if (!userId && !providerSubscriptionId) return unknownEvent;
        return {
          providerEventId: event.id,
          type: 'subscription.canceled',
          userId,
          providerSubscriptionId,
        };
      }

      default:
        return unknownEvent;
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
      if (response.status === 404 && (await isStripeResourceMissing(response))) {
        throw new SubscriptionNotFoundError(providerSubscriptionId);
      }
      throw new Error(`Stripe subscription cancellation failed with status ${response.status}`);
    }
  }

  /** Tira o agendamento de cancelamento: a assinatura continua renovando normalmente. */
  async resumeSubscription(providerSubscriptionId: string): Promise<void> {
    const response = await fetch(new URL(`/v1/subscriptions/${providerSubscriptionId}`, env.PAYMENT_API_BASE_URL), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.PAYMENT_API_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: toFormBody({ cancel_at_period_end: 'false' }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      if (response.status === 404 && (await isStripeResourceMissing(response))) {
        throw new SubscriptionNotFoundError(providerSubscriptionId);
      }
      throw new Error(`Stripe subscription reactivation failed with status ${response.status}`);
    }
  }
}
