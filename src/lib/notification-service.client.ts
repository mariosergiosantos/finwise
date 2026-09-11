import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

export type NotificationChannel = 'EMAIL' | 'SMS' | 'WHATSAPP';

export type SendNotificationInput = {
  channel: NotificationChannel;
  recipient: string;
  templateKey: string;
  templateData: Record<string, unknown>;
  subject?: string;
  fallbackBody: string;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
};

export type SendTransactionalEmailInput = {
  recipient: string;
  templateKey: string;
  templateData: Record<string, unknown>;
  subject: string;
  fallbackBody: string;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
};

export class NotificationServiceClient {
  private readonly timeoutMs = 5_000;

  constructor(private readonly baseUrl: string) {}

  /**
   * Envia uma notificacao por um canal especifico (EMAIL, SMS ou WHATSAPP).
   * Mesmo padrao de resiliencia dos demais metodos deste cliente: uma falha e
   * apenas logada, nunca propaga excecao para o fluxo principal do chamador.
   */
  async sendNotification(input: SendNotificationInput): Promise<void> {
    try {
      const response = await fetch(new URL('/internal/notifications', this.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': signInternalToken('notification-service'),
          'x-correlation-id': getLogContext().correlationId,
        },
        body: JSON.stringify({
          channel: input.channel,
          recipient: input.recipient,
          subject: input.subject,
          body: input.fallbackBody,
          templateKey: input.templateKey,
          templateData: input.templateData,
          idempotencyKey: input.idempotencyKey,
          metadata: input.metadata,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`notification-service /internal/notifications returned ${response.status}`);
      }
    } catch (err) {
      console.warn(
        `[NotificationServiceClient] sendNotification (${input.channel}) falhou — notificacao nao sera entregue, fluxo principal segue:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  async sendTransactionalEmail(input: SendTransactionalEmailInput): Promise<void> {
    return this.sendNotification({ ...input, channel: 'EMAIL' });
  }
}

export const notificationServiceClient = new NotificationServiceClient(env.NOTIFICATION_SERVICE_URL);
