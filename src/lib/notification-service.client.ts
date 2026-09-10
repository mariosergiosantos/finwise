import { env } from '../config/env';
import { getLogContext } from './logger-instance';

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

  constructor(
    private readonly baseUrl: string,
    private readonly serviceToken: string,
  ) {}

  async sendTransactionalEmail(input: SendTransactionalEmailInput): Promise<void> {
    try {
      const response = await fetch(new URL('/internal/notifications', this.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': this.serviceToken,
          'x-correlation-id': getLogContext().correlationId,
        },
        body: JSON.stringify({
          channel: 'EMAIL',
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
        '[NotificationServiceClient] sendTransactionalEmail falhou — e-mail nao sera entregue, fluxo principal segue:',
        err instanceof Error ? err.message : String(err),
      );
    }
  }
}

export const notificationServiceClient = new NotificationServiceClient(
  env.NOTIFICATION_SERVICE_URL,
  env.SERVICE_TOKEN,
);
