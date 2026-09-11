import { ChannelNotConfiguredError, type NotificationProvider } from './notification-provider';
import { NotificationProviderRegistry } from './notification-provider.registry';

function loadRegistryWith(overrides: { SMS_ENABLED?: boolean; WHATSAPP_ENABLED?: boolean }) {
  let NotificationProviderRegistry!: typeof import('./notification-provider.registry').NotificationProviderRegistry;
  let SmsNotificationProvider!: typeof import('./sms-notification.provider').SmsNotificationProvider;
  let WhatsappNotificationProvider!: typeof import('./whatsapp-notification.provider').WhatsappNotificationProvider;
  let UnconfiguredNotificationProvider!: typeof import('./unconfigured-notification.provider').UnconfiguredNotificationProvider;

  jest.isolateModules(() => {
    jest.doMock('../config/env', () => ({
      env: {
        SMS_ENABLED: overrides.SMS_ENABLED ?? false,
        WHATSAPP_ENABLED: overrides.WHATSAPP_ENABLED ?? false,
        TWILIO_SMS_FROM: '+15559998888',
        TWILIO_WHATSAPP_FROM: '+15559998888',
      },
    }));

    ({ NotificationProviderRegistry } = require('./notification-provider.registry'));
    ({ SmsNotificationProvider } = require('./sms-notification.provider'));
    ({ WhatsappNotificationProvider } = require('./whatsapp-notification.provider'));
    ({ UnconfiguredNotificationProvider } = require('./unconfigured-notification.provider'));
  });

  return { NotificationProviderRegistry, SmsNotificationProvider, WhatsappNotificationProvider, UnconfiguredNotificationProvider };
}

describe('NotificationProviderRegistry', () => {
  it('returns the provider registered for a channel', async () => {
    const provider: NotificationProvider = {
      channel: 'EMAIL',
      name: 'custom',
      send: jest.fn().mockResolvedValue({ provider: 'custom' }),
    };
    const registry = new NotificationProviderRegistry([provider]);

    expect(registry.get('EMAIL')).toBe(provider);
  });

  it('returns an explicit unconfigured provider for unknown channels', async () => {
    const registry = new NotificationProviderRegistry([]);
    const provider = registry.get('SMS');

    await expect(provider.send({
      id: 'n1',
      channel: 'SMS',
      recipient: '+5500000000000',
      body: 'Body',
    })).rejects.toBeInstanceOf(ChannelNotConfiguredError);
  });

  it('registers the real Twilio SMS provider when SMS_ENABLED=true', () => {
    const { NotificationProviderRegistry: Registry, SmsNotificationProvider } = loadRegistryWith({ SMS_ENABLED: true });
    const registry = new Registry();

    expect(registry.get('SMS')).toBeInstanceOf(SmsNotificationProvider);
  });

  it('keeps the unconfigured SMS stub when SMS_ENABLED=false', () => {
    const { NotificationProviderRegistry: Registry, UnconfiguredNotificationProvider } = loadRegistryWith({ SMS_ENABLED: false });
    const registry = new Registry();

    expect(registry.get('SMS')).toBeInstanceOf(UnconfiguredNotificationProvider);
  });

  it('registers the real Twilio WhatsApp provider when WHATSAPP_ENABLED=true', () => {
    const { NotificationProviderRegistry: Registry, WhatsappNotificationProvider } = loadRegistryWith({ WHATSAPP_ENABLED: true });
    const registry = new Registry();

    expect(registry.get('WHATSAPP')).toBeInstanceOf(WhatsappNotificationProvider);
  });

  it('keeps the unconfigured WhatsApp stub when WHATSAPP_ENABLED=false', () => {
    const { NotificationProviderRegistry: Registry, UnconfiguredNotificationProvider } = loadRegistryWith({ WHATSAPP_ENABLED: false });
    const registry = new Registry();

    expect(registry.get('WHATSAPP')).toBeInstanceOf(UnconfiguredNotificationProvider);
  });
});
