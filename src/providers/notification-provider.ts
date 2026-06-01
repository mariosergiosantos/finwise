import type { NotificationChannel } from '../modules/notifications/notifications.schema';

export type NotificationPayload = {
  id: string;
  channel: NotificationChannel;
  recipient: string;
  subject?: string | null;
  body: string;
  templateKey?: string | null;
  templateData?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
};

export type NotificationSendResult = {
  provider: string;
  messageId?: string;
  metadata?: Record<string, unknown>;
};

export interface NotificationProvider {
  readonly channel: NotificationChannel;
  readonly name: string;
  send(payload: NotificationPayload): Promise<NotificationSendResult>;
}

export class ChannelNotConfiguredError extends Error {
  constructor(channel: NotificationChannel) {
    super(`${channel} notification provider is not configured.`);
    this.name = 'ChannelNotConfiguredError';
  }
}
