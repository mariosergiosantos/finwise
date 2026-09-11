jest.mock('./auth-service.client', () => ({
  getInternalUserById: jest.fn(),
  getInternalNotificationPreferences: jest.fn(),
}));

jest.mock('./notification-service.client', () => {
  const actual = jest.requireActual('./notification-service.client');
  return {
    ...actual,
    notificationServiceClient: { sendToChannel: jest.fn().mockResolvedValue(undefined) },
  };
});

import { getInternalUserById, getInternalNotificationPreferences } from './auth-service.client';
import { notificationServiceClient } from './notification-service.client';
import { notifyUser } from './notify-user';

const EVENT = {
  templateKey: 'plan-changed',
  templateData: { previousPlanName: 'Free', newPlanName: 'Pro' },
  subject: 'Seu plano FinWise foi atualizado para Pro',
  fallbackBody: 'Seu plano mudou.',
  idempotencyKey: 'plan-changed:user-1:PRO:2026-09-10T10:00',
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  (notificationServiceClient.sendToChannel as jest.Mock).mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('notifyUser', () => {
  it('sends only EMAIL when there are no notification preferences (current behaviour preserved)', async () => {
    (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
    (getInternalNotificationPreferences as jest.Mock).mockResolvedValue(null);

    await notifyUser('user-1', EVENT);

    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledTimes(1);
    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'EMAIL',
        recipient: 'user@example.com',
        idempotencyKey: 'plan-changed:user-1:PRO:2026-09-10T10:00:EMAIL',
      }),
    );
  });

  it('sends EMAIL, SMS and WHATSAPP with distinct idempotencyKeys when all are enabled with a phone number', async () => {
    (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
    (getInternalNotificationPreferences as jest.Mock).mockResolvedValue({
      phoneNumber: '+5511999999999',
      emailEnabled: true,
      smsEnabled: true,
      whatsappEnabled: true,
      pushEnabled: false,
    });

    await notifyUser('user-1', EVENT);

    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledTimes(3);
    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'EMAIL',
        recipient: 'user@example.com',
        idempotencyKey: 'plan-changed:user-1:PRO:2026-09-10T10:00:EMAIL',
      }),
    );
    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'SMS',
        recipient: '+5511999999999',
        idempotencyKey: 'plan-changed:user-1:PRO:2026-09-10T10:00:SMS',
      }),
    );
    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'WHATSAPP',
        recipient: '+5511999999999',
        idempotencyKey: 'plan-changed:user-1:PRO:2026-09-10T10:00:WHATSAPP',
      }),
    );
  });

  it('does not let a single channel failure prevent the other channels from being sent', async () => {
    (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
    (getInternalNotificationPreferences as jest.Mock).mockResolvedValue({
      phoneNumber: '+5511999999999',
      emailEnabled: true,
      smsEnabled: true,
      whatsappEnabled: true,
      pushEnabled: false,
    });
    (notificationServiceClient.sendToChannel as jest.Mock).mockImplementation((input: { channel: string }) => {
      if (input.channel === 'SMS') return Promise.reject(new Error('twilio down'));
      return Promise.resolve();
    });

    await expect(notifyUser('user-1', EVENT)).resolves.toBeUndefined();

    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledTimes(3);
    expect(console.warn).toHaveBeenCalled();
  });

  it('does nothing (just warns) when the user does not exist', async () => {
    (getInternalUserById as jest.Mock).mockResolvedValue(null);
    (getInternalNotificationPreferences as jest.Mock).mockResolvedValue(null);

    await notifyUser('user-1', EVENT);

    expect(notificationServiceClient.sendToChannel).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalled();
  });

  it('skips a channel with no recipient defensively instead of throwing', async () => {
    (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
    (getInternalNotificationPreferences as jest.Mock).mockResolvedValue({
      phoneNumber: null,
      emailEnabled: true,
      smsEnabled: true,
      whatsappEnabled: false,
      pushEnabled: false,
    });

    await notifyUser('user-1', EVENT);

    // resolveEnabledChannels already excludes SMS without a phone number, so only EMAIL fires.
    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledTimes(1);
    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'EMAIL' }),
    );
  });

  it('skips EMAIL defensively (with a warning) if the resolved recipient is empty', async () => {
    (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: '' });
    (getInternalNotificationPreferences as jest.Mock).mockResolvedValue(null);

    await notifyUser('user-1', EVENT);

    expect(notificationServiceClient.sendToChannel).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalled();
  });

  it('still sends EMAIL (fail-open) when fetching notification preferences rejects', async () => {
    (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
    (getInternalNotificationPreferences as jest.Mock).mockRejectedValue(new Error('auth-service timeout'));

    await expect(notifyUser('user-1', EVENT)).resolves.toBeUndefined();

    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledTimes(1);
    expect(notificationServiceClient.sendToChannel).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'EMAIL',
        recipient: 'user@example.com',
        idempotencyKey: 'plan-changed:user-1:PRO:2026-09-10T10:00:EMAIL',
      }),
    );
    expect(console.warn).toHaveBeenCalled();
  });

  it('never propagates an unexpected error to the caller (e.g. auth-service failure)', async () => {
    (getInternalUserById as jest.Mock).mockRejectedValue(new Error('auth-service unavailable'));
    (getInternalNotificationPreferences as jest.Mock).mockResolvedValue(null);

    await expect(notifyUser('user-1', EVENT)).resolves.toBeUndefined();
    expect(notificationServiceClient.sendToChannel).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalled();
  });
});
