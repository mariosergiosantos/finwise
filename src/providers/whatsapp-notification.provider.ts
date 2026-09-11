import { env } from '../config/env';
import { sendTwilioMessage } from '../lib/twilio-api.client';
import { resolveShortTextTemplate } from '../templates/short-text/registry';
import type { NotificationPayload, NotificationProvider, NotificationSendResult } from './notification-provider';

const WHATSAPP_PREFIX = 'whatsapp:';

export class WhatsappNotificationProvider implements NotificationProvider {
  readonly channel = 'WHATSAPP' as const;
  readonly name = 'twilio-whatsapp';

  async send(payload: NotificationPayload): Promise<NotificationSendResult> {
    const body = this.resolveBody(payload);

    const result = await sendTwilioMessage({
      to: `${WHATSAPP_PREFIX}${payload.recipient}`,
      from: `${WHATSAPP_PREFIX}${env.TWILIO_WHATSAPP_FROM}`,
      body,
    });

    return {
      provider: this.name,
      messageId: result.sid,
      metadata: { status: result.status },
    };
  }

  private resolveBody(payload: NotificationPayload): string {
    if (payload.templateKey) {
      const rendered = resolveShortTextTemplate(payload.templateKey, payload.templateData ?? {});
      if (rendered) {
        return rendered.body;
      }
    }

    return payload.body;
  }
}
