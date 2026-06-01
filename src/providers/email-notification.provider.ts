import nodemailer from 'nodemailer';
import { env } from '../config/env';
import type { NotificationPayload, NotificationProvider, NotificationSendResult } from './notification-provider';

export class EmailNotificationProvider implements NotificationProvider {
  readonly channel = 'EMAIL' as const;
  readonly name = 'smtp';

  async send(payload: NotificationPayload): Promise<NotificationSendResult> {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: buildSmtpAuth(env.SMTP_USER, env.SMTP_PASS),
    });

    const result = await transporter.sendMail({
      from: env.SMTP_FROM,
      to: payload.recipient,
      subject: payload.subject ?? '',
      text: payload.body,
    });

    return {
      provider: this.name,
      messageId: result.messageId,
    };
  }
}

export function buildSmtpAuth(user: string, pass: string) {
  return user || pass ? { user, pass } : undefined;
}
