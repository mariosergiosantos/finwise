import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';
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

export class NotificationServiceClient {
  private readonly timeoutMs = 5_000;

  constructor(private readonly baseUrl: string) {}

  async sendTransactionalEmail(input: SendTransactionalEmailInput): Promise<void> {
    await this.sendToChannel({ ...input, channel: 'EMAIL' });
  }

  /**
   * Envia uma notificacao para um canal especifico (EMAIL/SMS/WHATSAPP/PUSH), reaproveitando
   * a mesma logica HTTP de sendTransactionalEmail generalizada para aceitar channel/recipient
   * como parametros. Mesma resiliencia: qualquer falha e apenas logada, nunca propagada.
   */
  async sendToChannel(input: SendChannelNotificationInput): Promise<void> {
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
        `[NotificationServiceClient] sendToChannel(${input.channel}) falhou — notificacao nao sera entregue, fluxo principal segue:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }
}

export const notificationServiceClient = new NotificationServiceClient(env.NOTIFICATION_SERVICE_URL);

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
