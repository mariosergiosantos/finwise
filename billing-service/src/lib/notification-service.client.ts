import { getLogContext } from './logger-instance';
import { INTERNAL_SERVICE_NAME, signInternalMessage } from './internal-jwt';
import { redis } from './redis';
import type { InternalNotificationPreferences } from './auth-service.client';

export type NotificationChannel = 'EMAIL' | 'SMS' | 'WHATSAPP' | 'PUSH';

export type SendTransactionalEmailInput = {
  recipient: string;
  templateKey: string;
  templateData: Record<string, unknown>;
  subject: string;
  fallbackBody: string;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
};

export type SendChannelNotificationInput = SendTransactionalEmailInput & {
  channel: NotificationChannel;
};

/**
 * Stream de pedidos consumido pelo notification-service (worker de intake). Contrato em
 * notification-service/src/workers/intake.worker.ts.
 */
export const NOTIFICATION_REQUEST_STREAM = 'notifications.requests';

const PUBLISH_ATTEMPTS = 3;

type StreamPublisher = {
  xadd: (...args: string[]) => Promise<unknown>;
};

type NotificationRequest = {
  channel: NotificationChannel;
  recipient: string;
  subject?: string;
  body: string;
  templateKey: string;
  templateData: Record<string, unknown>;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
};

export class NotificationServiceClient {
  constructor(
    private readonly publisher: StreamPublisher = redis as unknown as StreamPublisher,
    private readonly retryDelayMs = 200,
  ) {}

  async sendTransactionalEmail(input: SendTransactionalEmailInput): Promise<void> {
    await this.sendToChannel({ ...input, channel: 'EMAIL' });
  }

  /** Enfileira uma notificacao para um canal especifico (EMAIL/SMS/WHATSAPP/PUSH). */
  async sendToChannel(input: SendChannelNotificationInput): Promise<void> {
    await this.publish({
      channel: input.channel,
      recipient: input.recipient,
      subject: input.subject,
      body: input.fallbackBody,
      templateKey: input.templateKey,
      templateData: input.templateData,
      idempotencyKey: input.idempotencyKey,
      metadata: input.metadata,
    });
  }

  /**
   * Publica o pedido no stream em vez de chamar o notification-service por HTTP: o
   * pedido fica retido no Redis ate ser consumido, entao o notification-service fora
   * do ar ou lento nao perde mais a notificacao. O conteudo vai assinado com a chave
   * Ed25519 deste servico (mesma garantia do achado I5 — escrever no Redis nao basta
   * para forjar um pedido). Se nem o Redis aceitar apos as tentativas, a falha e
   * apenas logada: notificar nunca derruba o fluxo principal do chamador.
   */
  private async publish(request: NotificationRequest): Promise<void> {
    const payload = JSON.stringify(request);
    const signature = signInternalMessage(`${NOTIFICATION_REQUEST_STREAM}\n${INTERNAL_SERVICE_NAME}\n${payload}`);
    const correlationId = getLogContext().correlationId;

    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.publisher.xadd(
          NOTIFICATION_REQUEST_STREAM, '*',
          'issuer', INTERNAL_SERVICE_NAME,
          'payload', payload,
          'signature', signature,
          'correlationId', correlationId,
        );
        return;
      } catch (err) {
        if (attempt >= PUBLISH_ATTEMPTS) {
          console.error(
            `[NotificationServiceClient] pedido de notificacao (${request.channel}, ${request.templateKey}) nao foi enfileirado apos ${attempt} tentativas — fluxo principal segue:`,
            err instanceof Error ? err.message : String(err),
          );
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * attempt));
      }
    }
  }
}

export const notificationServiceClient = new NotificationServiceClient();

/**
 * Decide quais canais disparar a partir das preferencias de notificacao do usuario.
 * Fail-open: sem preferencias (null/404), preserva o comportamento atual de sempre mandar
 * e-mail. SMS/WhatsApp só entram quando habilitados E há telefone cadastrado.
 */
export function resolveEnabledChannels(prefs: InternalNotificationPreferences | null): NotificationChannel[] {
  const channels: NotificationChannel[] = [];
  if (prefs?.emailEnabled ?? true) channels.push('EMAIL');
  if (prefs?.smsEnabled && prefs.phoneNumber) channels.push('SMS');
  if (prefs?.whatsappEnabled && prefs.phoneNumber) channels.push('WHATSAPP');
  return channels;
}
