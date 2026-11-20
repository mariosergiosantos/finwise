import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env';
import {
  ReactivationNotSupportedError,
  SubscriptionNotFoundError,
  type CreateCheckoutInput,
  type CreateCheckoutResult,
  type PaymentProvider,
  type PaymentWebhookEvent,
} from './payment-provider.interface';

function safeEqualHex(expectedHex: string, providedHex: string): boolean {
  const expected = Buffer.from(expectedHex, 'hex');
  const provided = Buffer.from(providedHex, 'hex');
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

function parseSignatureHeader(header: string): { ts?: string; v1?: string } {
  const parts: Record<string, string> = {};
  for (const entry of header.split(',')) {
    const [key, value] = entry.split('=');
    if (key && value) parts[key.trim()] = value.trim();
  }
  return { ts: parts.ts, v1: parts.v1 };
}

/**
 * Mercado Pago envia webhooks "finos" — só o tipo e o id do recurso — e espera que o
 * receptor busque o recurso completo de volta na API antes de agir. Diferente do Stripe
 * (que embute o payload inteiro no evento assinado).
 */
export class MercadoPagoProvider implements PaymentProvider {
  readonly name = 'mercadopago' as const;

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const response = await fetch(new URL('/preapproval', env.PAYMENT_API_BASE_URL), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.PAYMENT_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        reason: input.planName,
        external_reference: input.userId,
        payer_email: input.userEmail,
        back_url: input.successUrl,
        status: 'pending',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: input.amount,
          currency_id: input.currency,
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`Mercado Pago preapproval creation failed with status ${response.status}`);
    }

    const preapproval = (await response.json()) as { id: string; init_point: string };
    return { providerSessionId: preapproval.id, checkoutUrl: preapproval.init_point };
  }

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Record<string, string | undefined>,
  ): Promise<PaymentWebhookEvent | null> {
    const signatureHeader = headers['x-signature'];
    const requestId = headers['x-request-id'];
    if (!signatureHeader || !requestId) return null;

    let notification: { type: string; data: { id: string } };
    try {
      notification = JSON.parse(rawBody);
    } catch {
      return null;
    }

    const { ts, v1 } = parseSignatureHeader(signatureHeader);
    if (!ts || !v1) return null;

    const manifest = `id:${notification.data.id};request-id:${requestId};ts:${ts};`;
    const expected = createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET).update(manifest).digest('hex');
    if (!safeEqualHex(expected, v1)) return null;

    const resourceId = notification.data.id;

    if (notification.type === 'subscription_preapproval') {
      return this.resolvePreapprovalEvent(resourceId);
    }

    if (notification.type === 'payment') {
      return this.resolvePaymentEvent(resourceId);
    }

    return { providerEventId: `${notification.type}:${resourceId}`, type: 'unknown' };
  }

  // Mercado Pago não tem um equivalente a "cancelar no fim do período" para preapproval —
  // o status muda para `cancelled` imediatamente. `atPeriodEnd` é aceito só para satisfazer
  // a interface comum; o acesso pago real dura até `currentPeriodEnd` de qualquer forma,
  // já que não emitimos reembolso do ciclo em curso.
  // O preapproval cancelado não volta: não existe "desfazer" (o Stripe só agenda o fim do período).
  async resumeSubscription(_providerSubscriptionId: string): Promise<void> {
    throw new ReactivationNotSupportedError('mercadopago');
  }

  async cancelSubscription(providerSubscriptionId: string, _atPeriodEnd: boolean): Promise<void> {
    const response = await fetch(new URL(`/preapproval/${providerSubscriptionId}`, env.PAYMENT_API_BASE_URL), {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${env.PAYMENT_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'cancelled' }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      if (response.status === 404) {
        throw new SubscriptionNotFoundError(providerSubscriptionId);
      }
      throw new Error(`Mercado Pago subscription cancellation failed with status ${response.status}`);
    }
  }

  private async resolvePreapprovalEvent(preapprovalId: string): Promise<PaymentWebhookEvent> {
    const preapproval = await this.fetchResource<{
      id: string;
      status: string;
      external_reference: string;
      payer_id: number;
    }>(`/preapproval/${preapprovalId}`);

    const eventId = `preapproval:${preapproval.id}:${preapproval.status}`;

    if (preapproval.status === 'authorized') {
      return {
        providerEventId: eventId,
        type: 'checkout.completed',
        userId: preapproval.external_reference,
        providerSessionId: preapproval.id,
        providerCustomerId: String(preapproval.payer_id),
        providerSubscriptionId: preapproval.id,
      };
    }

    if (preapproval.status === 'cancelled') {
      return {
        providerEventId: eventId,
        type: 'subscription.canceled',
        userId: preapproval.external_reference,
        providerSubscriptionId: preapproval.id,
      };
    }

    return { providerEventId: eventId, type: 'unknown' };
  }

  private async resolvePaymentEvent(paymentId: string): Promise<PaymentWebhookEvent> {
    const payment = await this.fetchResource<{
      id: number;
      status: string;
      external_reference: string;
      transaction_amount: number;
      currency_id: string;
      date_approved: string | null;
    }>(`/v1/payments/${paymentId}`);

    const eventId = `payment:${payment.id}:${payment.status}`;
    const periodStart = payment.date_approved ? new Date(payment.date_approved) : new Date();
    const periodEnd = new Date(periodStart.getTime() + 30 * 24 * 60 * 60 * 1000);

    if (payment.status === 'approved') {
      return {
        providerEventId: eventId,
        type: 'invoice.paid',
        userId: payment.external_reference,
        periodEnd,
        invoice: {
          providerInvoiceId: String(payment.id),
          amount: payment.transaction_amount,
          currency: payment.currency_id,
          periodStart,
          periodEnd,
        },
      };
    }

    if (payment.status === 'rejected' || payment.status === 'cancelled') {
      return {
        providerEventId: eventId,
        type: 'payment.failed',
        userId: payment.external_reference,
      };
    }

    return { providerEventId: eventId, type: 'unknown' };
  }

  private async fetchResource<T>(path: string): Promise<T> {
    const response = await fetch(new URL(path, env.PAYMENT_API_BASE_URL), {
      headers: { Authorization: `Bearer ${env.PAYMENT_API_KEY}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`Mercado Pago resource fetch failed with status ${response.status} (${path})`);
    }

    return (await response.json()) as T;
  }
}
