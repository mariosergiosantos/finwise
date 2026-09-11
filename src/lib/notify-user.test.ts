jest.mock('./prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    notificationPreference: { findUnique: jest.fn() },
  },
}));

jest.mock('./notification-service.client', () => ({
  notificationServiceClient: { sendNotification: jest.fn().mockResolvedValue(undefined) },
}));

import { prisma } from './prisma';
import { notificationServiceClient } from './notification-service.client';
import { notifyUser } from './notify-user';

const baseEvent = {
  templateKey: 'welcome',
  templateData: { displayName: 'Maria' },
  subject: 'Bem-vindo(a)!',
  fallbackBody: 'Ola!',
  idempotencyKey: 'welcome:user-1',
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('notifyUser', () => {
  it('sends only EMAIL when the user has no notification preferences row', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ email: 'user@example.com' });
    (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue(null);

    await notifyUser('user-1', baseEvent);

    expect(notificationServiceClient.sendNotification).toHaveBeenCalledTimes(1);
    expect(notificationServiceClient.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'EMAIL',
        recipient: 'user@example.com',
        idempotencyKey: 'welcome:user-1:EMAIL',
      }),
    );
  });

  it('sends only EMAIL when SMS is enabled but there is no phone number', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ email: 'user@example.com' });
    (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue({
      phoneNumber: null,
      emailEnabled: true,
      smsEnabled: true,
      whatsappEnabled: false,
    });

    await notifyUser('user-1', baseEvent);

    expect(notificationServiceClient.sendNotification).toHaveBeenCalledTimes(1);
    expect(notificationServiceClient.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'EMAIL' }),
    );
  });

  it('sends EMAIL, SMS and WHATSAPP with distinct idempotency keys when all are enabled with a phone number', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ email: 'user@example.com' });
    (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue({
      phoneNumber: '+5511999999999',
      emailEnabled: true,
      smsEnabled: true,
      whatsappEnabled: true,
    });

    await notifyUser('user-1', baseEvent);

    expect(notificationServiceClient.sendNotification).toHaveBeenCalledTimes(3);
    const calls = (notificationServiceClient.sendNotification as jest.Mock).mock.calls.map((c) => c[0]);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ channel: 'EMAIL', recipient: 'user@example.com', idempotencyKey: 'welcome:user-1:EMAIL' }),
        expect.objectContaining({ channel: 'SMS', recipient: '+5511999999999', idempotencyKey: 'welcome:user-1:SMS' }),
        expect.objectContaining({ channel: 'WHATSAPP', recipient: '+5511999999999', idempotencyKey: 'welcome:user-1:WHATSAPP' }),
      ]),
    );
    const idempotencyKeys = calls.map((c) => c.idempotencyKey);
    expect(new Set(idempotencyKeys).size).toBe(3);
  });

  it('does not send EMAIL when emailEnabled is false', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ email: 'user@example.com' });
    (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue({
      phoneNumber: '+5511999999999',
      emailEnabled: false,
      smsEnabled: true,
      whatsappEnabled: false,
    });

    await notifyUser('user-1', baseEvent);

    expect(notificationServiceClient.sendNotification).toHaveBeenCalledTimes(1);
    expect(notificationServiceClient.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'SMS' }),
    );
  });

  it('does nothing when the user cannot be found', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue(null);

    await notifyUser('missing-user', baseEvent);

    expect(notificationServiceClient.sendNotification).not.toHaveBeenCalled();
  });

  it('falls back to EMAIL only and does not throw when reading preferences fails with a real error', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ email: 'user@example.com' });
    (prisma.notificationPreference.findUnique as jest.Mock).mockRejectedValue(
      new Error('relation "notification_preference" does not exist'),
    );

    await expect(notifyUser('user-1', baseEvent)).resolves.toBeUndefined();

    expect(notificationServiceClient.sendNotification).toHaveBeenCalledTimes(1);
    expect(notificationServiceClient.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'EMAIL',
        recipient: 'user@example.com',
        idempotencyKey: 'welcome:user-1:EMAIL',
      }),
    );
  });

  it('does not let one channel failure prevent the others from being dispatched', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ email: 'user@example.com' });
    (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue({
      phoneNumber: '+5511999999999',
      emailEnabled: true,
      smsEnabled: true,
      whatsappEnabled: false,
    });
    (notificationServiceClient.sendNotification as jest.Mock)
      .mockRejectedValueOnce(new Error('email channel down'))
      .mockResolvedValueOnce(undefined);

    await expect(notifyUser('user-1', baseEvent)).resolves.toBeUndefined();
    expect(notificationServiceClient.sendNotification).toHaveBeenCalledTimes(2);
  });
});
