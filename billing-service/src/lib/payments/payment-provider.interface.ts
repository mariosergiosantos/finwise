/**
 * Abstração de gateway de pagamento. Cada implementação (Stripe, Mercado Pago) fala o
 * protocolo específico do provider por baixo, mas o resto do billing-service (payment.service.ts)
 * só conhece este contrato — trocar de provider é trocar a implementação resolvida em
 * `provider-factory.ts`, sem tocar em rotas, controllers ou no schema de domínio.
 *
 * Espelha o padrão de injeção por interface já usado em `feature-gate.interface.ts` do
 * core-finance-service.
 */

export interface CreateCheckoutInput {
  userId: string;
  userEmail: string;
  planType: string;
  planName: string;
  /** Valor final já com desconto de cupom aplicado, em BRL (não em centavos). */
  amount: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CreateCheckoutResult {
  providerSessionId: string;
  checkoutUrl: string;
}

export type PaymentWebhookEventType =
  | 'checkout.completed'
  | 'invoice.paid'
  | 'payment.failed'
  | 'subscription.canceled'
  | 'unknown';

export interface PaymentWebhookInvoiceData {
  providerInvoiceId: string;
  amount: number;
  currency: string;
  hostedInvoiceUrl?: string;
  periodStart: Date;
  periodEnd: Date;
}

export interface PaymentWebhookEvent {
  providerEventId: string;
  type: PaymentWebhookEventType;
  /**
   * Dono do evento. Ausente em `type === 'unknown'` e, nos eventos de fatura e assinatura,
   * quando o provider não consegue lê-lo do payload. Nesse caso o `payment.service` resolve
   * o usuário pelo `providerSubscriptionId`.
   */
  userId?: string;
  /** Presente em `checkout.completed` — usado para localizar o `CheckoutSession` pendente. */
  providerSessionId?: string;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  periodEnd?: Date;
  invoice?: PaymentWebhookInvoiceData;
}

export interface PaymentProvider {
  readonly name: 'stripe' | 'mercadopago';

  createCheckoutSession(input: CreateCheckoutInput): Promise<CreateCheckoutResult>;

  /**
   * Verifica a assinatura do webhook e normaliza o payload. Retorna `null` quando a
   * assinatura é inválida — o chamador deve responder 401 e não persistir nada. Um
   * evento de tipo `'unknown'` tem assinatura válida mas não é um evento que o billing-service
   * processa (ex.: `customer.created`) — deve ser registrado como recebido e ignorado.
   */
  verifyAndParseWebhook(
    rawBody: string,
    headers: Record<string, string | undefined>,
  ): Promise<PaymentWebhookEvent | null>;

  /**
   * Cancela a assinatura no gateway. Lança `SubscriptionNotFoundError` quando o gateway
   * responde que a assinatura não existe mais (ex.: 404 do Stripe — já cancelada fora do
   * app); qualquer outro erro (rede, timeout, 5xx) lança um `Error` genérico.
   */
  cancelSubscription(providerSubscriptionId: string, atPeriodEnd: boolean): Promise<void>;

  /**
   * Desfaz um cancelamento agendado para o fim do período (a assinatura volta a renovar).
   * Lança `ReactivationNotSupportedError` quando o gateway cancela de forma irreversível.
   */
  resumeSubscription(providerSubscriptionId: string): Promise<void>;
}

/** O gateway não tem como desfazer o cancelamento (ex.: Mercado Pago, que cancela na hora). */
export class ReactivationNotSupportedError extends Error {
  constructor(provider: string) {
    super(`Provider ${provider} cannot reactivate a cancelled subscription`);
    this.name = 'ReactivationNotSupportedError';
  }
}

/**
 * Assinatura já não existe no gateway (ex.: Stripe 404 / `resource_missing` no
 * `DELETE /v1/subscriptions/:id`). O chamador (`BillingService.updateCurrentPlan`) trata
 * isso como "já cancelada" e segue com o downgrade local, em vez de responder 502.
 */
export class SubscriptionNotFoundError extends Error {
  constructor(providerSubscriptionId: string) {
    super(`Subscription ${providerSubscriptionId} not found at the payment provider`);
    this.name = 'SubscriptionNotFoundError';
  }
}
