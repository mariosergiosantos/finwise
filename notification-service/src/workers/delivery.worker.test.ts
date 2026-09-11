const mockRedis = {
  xgroup: jest.fn(),
  xreadgroup: jest.fn(),
  xack: jest.fn(),
  xadd: jest.fn(),
  on: jest.fn(),
};
const redisConstructor = jest.fn(() => mockRedis);
const mockDb = {
  notification: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  notificationDeliveryAttempt: {
    create: jest.fn(),
  },
};

jest.mock('ioredis', () => {
  return jest.fn().mockImplementation(() => redisConstructor());
});

jest.mock('../lib/prisma', () => ({
  prisma: mockDb,
}));

jest.mock('../lib/redis', () => ({
  redis: mockRedis,
}));

import { processDeliveryMessage } from './delivery.worker';
import { NOTIFICATION_DELIVERY_STREAM } from '../modules/notifications/notifications.service';
import { NotificationProviderRegistry } from '../providers/notification-provider.registry';
import type { NotificationProvider } from '../providers/notification-provider';

describe('delivery worker', () => {
  const redis = mockRedis;
  const db = mockDb;
  const emailProvider: NotificationProvider = {
    channel: 'EMAIL',
    name: 'smtp',
    send: jest.fn(),
  };
  const registry = new NotificationProviderRegistry([emailProvider]);

  beforeEach(() => {
    jest.clearAllMocks();
    redisConstructor.mockReturnValue(mockRedis);
    redis.xack.mockResolvedValue(1);
    redis.xadd.mockResolvedValue('retry-id');
    db.notification.update.mockResolvedValue({});
    db.notificationDeliveryAttempt.create.mockResolvedValue({});
  });

  it('acknowledges malformed messages without processing', async () => {
    await processDeliveryMessage('1-0', ['foo', 'bar'], { db, redisClient: redis, providerRegistry: registry });

    expect(db.notification.findUnique).not.toHaveBeenCalled();
    expect(redis.xack).toHaveBeenCalledWith(NOTIFICATION_DELIVERY_STREAM, 'notification-service-delivery', '1-0');
  });

  it('sends a queued email and marks it as sent', async () => {
    db.notification.findUnique.mockResolvedValue({
      id: 'n1',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Subject',
      body: 'Body',
      attempts: 0,
      status: 'QUEUED',
    });
    (emailProvider.send as jest.Mock).mockResolvedValue({ provider: 'smtp', messageId: 'msg-1' });

    await processDeliveryMessage('1-1', ['notificationId', 'n1'], {
      db,
      redisClient: redis,
      providerRegistry: registry,
      maxAttempts: 3,
    });

    expect(emailProvider.send).toHaveBeenCalledWith(expect.objectContaining({
      id: 'n1',
      channel: 'EMAIL',
      recipient: 'user@test.com',
    }));
    expect(db.notification.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'n1' },
      data: { status: 'PROCESSING', attempts: 1 },
    });
    expect(db.notificationDeliveryAttempt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        notificationId: 'n1',
        provider: 'smtp',
        status: 'SENT',
        attemptNumber: 1,
        metadata: { messageId: 'msg-1' },
      }),
    });
    expect(db.notification.update).toHaveBeenLastCalledWith({
      where: { id: 'n1' },
      data: expect.objectContaining({ status: 'SENT', lastError: null, sentAt: expect.any(Date) }),
    });
    expect(redis.xack).toHaveBeenCalledWith(NOTIFICATION_DELIVERY_STREAM, 'notification-service-delivery', '1-1');
  });

  it('records a failed attempt and requeues when attempts remain', async () => {
    db.notification.findUnique.mockResolvedValue({
      id: 'n2',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Subject',
      body: 'Body',
      attempts: 1,
      status: 'QUEUED',
    });
    (emailProvider.send as jest.Mock).mockRejectedValue(new Error('smtp unavailable'));

    await processDeliveryMessage('1-2', ['notificationId', 'n2'], {
      db,
      redisClient: redis,
      providerRegistry: registry,
      maxAttempts: 3,
    });

    expect(db.notificationDeliveryAttempt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        notificationId: 'n2',
        provider: 'smtp',
        status: 'FAILED',
        attemptNumber: 2,
        error: 'smtp unavailable',
      }),
    });
    expect(db.notification.update).toHaveBeenLastCalledWith({
      where: { id: 'n2' },
      data: { status: 'QUEUED', lastError: 'smtp unavailable', failedAt: null },
    });
    expect(redis.xadd).toHaveBeenCalledWith(
      NOTIFICATION_DELIVERY_STREAM,
      '*',
      'notificationId',
      'n2',
      'retryOf',
      '1-2',
      'correlationId',
      expect.any(String),
    );
  });

  it('marks the notification as failed when max attempts is reached', async () => {
    db.notification.findUnique.mockResolvedValue({
      id: 'n3',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Subject',
      body: 'Body',
      attempts: 2,
      status: 'QUEUED',
    });
    (emailProvider.send as jest.Mock).mockRejectedValue(new Error('permanent failure'));

    await processDeliveryMessage('1-3', ['notificationId', 'n3'], {
      db,
      redisClient: redis,
      providerRegistry: registry,
      maxAttempts: 3,
    });

    expect(db.notification.update).toHaveBeenLastCalledWith({
      where: { id: 'n3' },
      data: { status: 'FAILED', lastError: 'permanent failure', failedAt: expect.any(Date) },
    });
    expect(redis.xadd).not.toHaveBeenCalled();
  });

  it('acknowledges already completed notifications', async () => {
    db.notification.findUnique.mockResolvedValue({ id: 'n4', status: 'SENT' });

    await processDeliveryMessage('1-4', ['notificationId', 'n4'], { db, redisClient: redis, providerRegistry: registry });

    expect(emailProvider.send).not.toHaveBeenCalled();
    expect(redis.xack).toHaveBeenCalledWith(NOTIFICATION_DELIVERY_STREAM, 'notification-service-delivery', '1-4');
  });

  it('acknowledges missing notifications', async () => {
    db.notification.findUnique.mockResolvedValue(null);

    await processDeliveryMessage('1-5', ['notificationId', 'missing'], { db, redisClient: redis, providerRegistry: registry });

    expect(emailProvider.send).not.toHaveBeenCalled();
    expect(redis.xack).toHaveBeenCalledWith(NOTIFICATION_DELIVERY_STREAM, 'notification-service-delivery', '1-5');
  });

  it('stores provider metadata when a send result includes it', async () => {
    db.notification.findUnique.mockResolvedValue({
      id: 'n6',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: null,
      body: 'Body',
      attempts: null,
      status: 'QUEUED',
      metadata: { priority: 'high' },
    });
    (emailProvider.send as jest.Mock).mockResolvedValue({
      provider: 'smtp',
      metadata: { providerMessageId: 'provider-1' },
    });

    await processDeliveryMessage('1-6', ['notificationId', 'n6', 'correlationId', 'corr-1'], {
      db,
      redisClient: redis,
      providerRegistry: registry,
      maxAttempts: 3,
    });

    expect(db.notificationDeliveryAttempt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        metadata: { providerMessageId: 'provider-1' },
        attemptNumber: 1,
      }),
    });
  });

  it('stores undefined metadata when provider returns no metadata or message id', async () => {
    db.notification.findUnique.mockResolvedValue({
      id: 'n8',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Subject',
      body: 'Body',
      attempts: 0,
      status: 'QUEUED',
    });
    (emailProvider.send as jest.Mock).mockResolvedValue({ provider: 'smtp' });

    await processDeliveryMessage('1-8', ['notificationId', 'n8'], {
      db,
      redisClient: redis,
      providerRegistry: registry,
    });

    expect(db.notificationDeliveryAttempt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        metadata: undefined,
      }),
    });
  });

  it('uses a generic error message when provider throws a non-error value', async () => {
    db.notification.findUnique.mockResolvedValue({
      id: 'n7',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Subject',
      body: 'Body',
      attempts: 0,
      status: 'QUEUED',
    });
    (emailProvider.send as jest.Mock).mockRejectedValue({});

    await processDeliveryMessage('1-7', ['notificationId', 'n7'], {
      db,
      redisClient: redis,
      providerRegistry: registry,
      maxAttempts: 1,
    });

    expect(db.notification.update).toHaveBeenLastCalledWith({
      where: { id: 'n7' },
      data: {
        status: 'FAILED',
        lastError: 'Notification delivery failed.',
        failedAt: expect.any(Date),
      },
    });
  });

  it('can use default dependencies for messages that do not need a provider', async () => {
    db.notification.findUnique.mockResolvedValue(null);

    await processDeliveryMessage('1-9', ['notificationId', 'missing']);

    expect(db.notification.findUnique).toHaveBeenCalledWith({ where: { id: 'missing' } });
    expect(redis.xack).toHaveBeenCalledWith(NOTIFICATION_DELIVERY_STREAM, 'notification-service-delivery', '1-9');
  });
});
