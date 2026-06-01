import { NotificationProviderRegistry } from './notification-provider.registry';
import { ChannelNotConfiguredError, type NotificationProvider } from './notification-provider';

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
});
