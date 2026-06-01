import type { NotificationChannel } from '../modules/notifications/notifications.schema';
import {
  ChannelNotConfiguredError,
  type NotificationPayload,
  type NotificationProvider,
  type NotificationSendResult,
} from './notification-provider';

export class UnconfiguredNotificationProvider implements NotificationProvider {
  readonly name: string;

  constructor(readonly channel: NotificationChannel) {
    this.name = `${channel.toLowerCase()}-unconfigured`;
  }

  async send(_payload: NotificationPayload): Promise<NotificationSendResult> {
    throw new ChannelNotConfiguredError(this.channel);
  }
}
