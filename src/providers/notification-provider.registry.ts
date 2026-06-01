import type { NotificationChannel } from '../modules/notifications/notifications.schema';
import { EmailNotificationProvider } from './email-notification.provider';
import type { NotificationProvider } from './notification-provider';
import { UnconfiguredNotificationProvider } from './unconfigured-notification.provider';

export class NotificationProviderRegistry {
  private readonly providers: Map<NotificationChannel, NotificationProvider>;

  constructor(providers: NotificationProvider[] = [
    new EmailNotificationProvider(),
    new UnconfiguredNotificationProvider('SMS'),
    new UnconfiguredNotificationProvider('WHATSAPP'),
    new UnconfiguredNotificationProvider('PUSH'),
  ]) {
    this.providers = new Map(providers.map((provider) => [provider.channel, provider]));
  }

  get(channel: NotificationChannel): NotificationProvider {
    const provider = this.providers.get(channel);

    if (!provider) {
      return new UnconfiguredNotificationProvider(channel);
    }

    return provider;
  }
}

export const notificationProviderRegistry = new NotificationProviderRegistry();
