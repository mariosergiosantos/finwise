import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { createServiceLogger } from '../lib/logger-instance';
import { LOGO_CID, LOGO_PNG } from '../templates/email/logo-asset';
import { resolveEmailTemplate } from '../templates/registry';
import type { NotificationPayload, NotificationProvider, NotificationSendResult } from './notification-provider';

const logger = createServiceLogger('email-notification-provider');

type EmailContent = {
  subject: string;
  text: string;
  html?: string;
};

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

    const { subject, text, html } = this.renderContent(payload);

    const result = await transporter.sendMail({
      from: env.SMTP_FROM,
      to: payload.recipient,
      subject,
      text,
      ...(html ? { html } : {}),
      // O logo vai embutido (cid:), so quando o HTML o referencia; assim aparece sem hospedagem nem rede.
      ...(html?.includes(`cid:${LOGO_CID}`)
        ? { attachments: [{ filename: 'finwise.png', content: LOGO_PNG, cid: LOGO_CID, contentType: 'image/png', contentDisposition: 'inline' as const }] }
        : {}),
    });

    return {
      provider: this.name,
      messageId: result.messageId,
    };
  }

  private renderContent(payload: NotificationPayload): EmailContent {
    if (payload.templateKey) {
      const template = resolveEmailTemplate(payload.templateKey);
      if (template) {
        return template(payload.templateData ?? {});
      }

      logger.warn(`Unknown templateKey "${payload.templateKey}", falling back to raw subject/body.`);
    }

    return { subject: payload.subject ?? '', text: payload.body };
  }
}

export function buildSmtpAuth(user: string, pass: string) {
  return user || pass ? { user, pass } : undefined;
}
