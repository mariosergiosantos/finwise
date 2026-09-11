import { env } from '../config/env';
import type { NotificationChannel } from '../modules/notifications/notifications.schema';
import { EmailNotificationProvider } from './email-notification.provider';
import type { NotificationProvider } from './notification-provider';
import { SmsNotificationProvider } from './sms-notification.provider';
import { UnconfiguredNotificationProvider } from './unconfigured-notification.provider';
import { WhatsappNotificationProvider } from './whatsapp-notification.provider';

function defaultProviders(): NotificationProvider[] {
  return [
    new EmailNotificationProvider(),
    env.SMS_ENABLED ? new SmsNotificationProvider() : new UnconfiguredNotificationProvider('SMS'),
    env.WHATSAPP_ENABLED ? new WhatsappNotificationProvider() : new UnconfiguredNotificationProvider('WHATSAPP'),
    new UnconfiguredNotificationProvider('PUSH'),
  ];
}

export class NotificationProviderRegistry {
  private readonly providers: Map<NotificationChannel, NotificationProvider>;

  constructor(providers: NotificationProvider[] = defaultProviders()) {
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
