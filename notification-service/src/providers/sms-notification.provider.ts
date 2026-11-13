import { env } from '../config/env';
import { toSmsText } from '../lib/sms-text';
import { sendTwilioMessage } from '../lib/twilio-api.client';
import { resolveShortTextTemplate } from '../templates/short-text/registry';
import type { NotificationPayload, NotificationProvider, NotificationSendResult } from './notification-provider';

export class SmsNotificationProvider implements NotificationProvider {
  readonly channel = 'SMS' as const;
  readonly name = 'twilio-sms';

  async send(payload: NotificationPayload): Promise<NotificationSendResult> {
    const body = this.resolveBody(payload);

    const result = await sendTwilioMessage({
      to: payload.recipient,
      from: env.TWILIO_SMS_FROM,
      body: toSmsText(body),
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
