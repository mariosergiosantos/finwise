const mockRedis = {
  xgroup: jest.fn(),
  xreadgroup: jest.fn(),
  xack: jest.fn(),
  xadd: jest.fn(),
  get: jest.fn(),
  set: jest.fn(),
  zadd: jest.fn(),
  zrangebyscore: jest.fn(),
  zrem: jest.fn(),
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
import { NOTIFICATION_RETRY_ZSET } from './delivery-retry';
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
    redis.get.mockResolvedValue(null);
    redis.set.mockResolvedValue('OK');
    redis.zadd.mockResolvedValue(1);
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
      now: () => 1_000_000,
      retryBaseDelayMs: 30_000,
      retryMaxDelayMs: 900_000,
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
    // IA-02: NAO reentrega na hora; agenda a proxima tentativa com atraso exponencial (2a falha = base * 2).
    expect(redis.xadd).not.toHaveBeenCalled();
    expect(redis.zadd).toHaveBeenCalledTimes(1);
    const [key, dueAt, member] = redis.zadd.mock.calls[0];
    expect(key).toBe(NOTIFICATION_RETRY_ZSET);
    expect(dueAt).toBe(1_000_000 + 2 * 30_000);
    expect(JSON.parse(member)).toEqual({ notificationId: 'n2', retryOf: '1-2', correlationId: expect.any(String) });
    expect(redis.xack).toHaveBeenCalledWith(NOTIFICATION_DELIVERY_STREAM, 'notification-service-delivery', '1-2');
    // O agendamento precisa existir antes do ACK (senao uma queda entre os dois perderia o retry).
    expect(redis.zadd.mock.invocationCallOrder[0]).toBeLessThan(redis.xack.mock.invocationCallOrder[0]);
  });

  it('o atraso respeita o teto configurado', async () => {
    db.notification.findUnique.mockResolvedValue({ id: 'n2b', channel: 'EMAIL', recipient: 'a@b.c', body: 'b', attempts: 5, status: 'QUEUED' });
    (emailProvider.send as jest.Mock).mockRejectedValue(new Error('smtp unavailable'));

    await processDeliveryMessage('1-2b', ['notificationId', 'n2b'], {
      db,
      redisClient: redis,
      providerRegistry: registry,
      maxAttempts: 10,
      now: () => 0,
      retryBaseDelayMs: 30_000,
      retryMaxDelayMs: 100_000,
    });

    expect(redis.zadd.mock.calls[0][1]).toBe(100_000);
  });

  describe('idempotência do envio (IA-03)', () => {
    const queued = { id: 'n10', channel: 'EMAIL', recipient: 'user@test.com', subject: 'S', body: 'B', attempts: 0, status: 'QUEUED' };
    const sentKey = 'notifications.delivery_sent:n10';

    it('guarda a marca de envio no Redis logo depois do envio, antes de gravar no banco', async () => {
      db.notification.findUnique.mockResolvedValue(queued);
      (emailProvider.send as jest.Mock).mockResolvedValue({ provider: 'smtp', messageId: 'msg-10' });

      await processDeliveryMessage('1-10', ['notificationId', 'n10'], { db, redisClient: redis, providerRegistry: registry });

      expect(redis.set).toHaveBeenCalledWith(sentKey, JSON.stringify({ provider: 'smtp', messageId: 'msg-10' }), 'EX', 7 * 24 * 60 * 60);
      expect(redis.set.mock.invocationCallOrder[0]).toBeLessThan(db.notificationDeliveryAttempt.create.mock.invocationCallOrder[0]);
    });

    it('banco falha logo depois do envio: não dá ACK, e a reentrega NÃO envia de novo', async () => {
      db.notification.findUnique.mockResolvedValue(queued);
      (emailProvider.send as jest.Mock).mockResolvedValue({ provider: 'smtp', messageId: 'msg-10' });
      db.notificationDeliveryAttempt.create.mockRejectedValueOnce(new Error('db down'));

      await expect(
        processDeliveryMessage('1-10', ['notificationId', 'n10'], { db, redisClient: redis, providerRegistry: registry }),
      ).rejects.toThrow('db down');

      expect(emailProvider.send).toHaveBeenCalledTimes(1);
      expect(redis.xack).not.toHaveBeenCalled();
      // Falha do banco depois do envio nao pode virar "falha de entrega" (nada de FAILED nem retry agendado).
      expect(redis.zadd).not.toHaveBeenCalled();
      expect(db.notification.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }));

      // Reentrega (XAUTOCLAIM): a notificacao esta PROCESSING e a marca existe.
      jest.clearAllMocks();
      redis.xack.mockResolvedValue(1);
      redis.get.mockResolvedValue(JSON.stringify({ provider: 'smtp', messageId: 'msg-10' }));
      db.notification.update.mockResolvedValue({});
      db.notificationDeliveryAttempt.create.mockResolvedValue({});
      db.notification.findUnique.mockResolvedValue({ ...queued, status: 'PROCESSING', attempts: 1 });

      await processDeliveryMessage('1-10', ['notificationId', 'n10'], { db, redisClient: redis, providerRegistry: registry });

      expect(redis.get).toHaveBeenCalledWith(sentKey);
      expect(emailProvider.send).not.toHaveBeenCalled();
      // Nao conta tentativa nova: so completa o registro da tentativa que ja enviou.
      expect(db.notification.update).toHaveBeenCalledTimes(1);
      expect(db.notificationDeliveryAttempt.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ notificationId: 'n10', provider: 'smtp', status: 'SENT', attemptNumber: 1, metadata: { messageId: 'msg-10' } }),
      });
      expect(db.notification.update).toHaveBeenCalledWith({
        where: { id: 'n10' },
        data: expect.objectContaining({ status: 'SENT', lastError: null, sentAt: expect.any(Date) }),
      });
      expect(redis.xack).toHaveBeenCalledWith(NOTIFICATION_DELIVERY_STREAM, 'notification-service-delivery', '1-10');
    });

    it('falha ao gravar a marca no Redis não impede de registrar o envio no banco', async () => {
      db.notification.findUnique.mockResolvedValue(queued);
      (emailProvider.send as jest.Mock).mockResolvedValue({ provider: 'smtp' });
      redis.set.mockRejectedValue(new Error('redis down'));

      await processDeliveryMessage('1-10', ['notificationId', 'n10'], { db, redisClient: redis, providerRegistry: registry });

      expect(db.notification.update).toHaveBeenLastCalledWith({ where: { id: 'n10' }, data: expect.objectContaining({ status: 'SENT' }) });
      expect(redis.xack).toHaveBeenCalled();
    });

    it('não consegue ler a marca (Redis fora): falha antes de enviar, sem ACK, para não arriscar duplicar', async () => {
      db.notification.findUnique.mockResolvedValue(queued);
      redis.get.mockRejectedValue(new Error('redis down'));

      await expect(
        processDeliveryMessage('1-10', ['notificationId', 'n10'], { db, redisClient: redis, providerRegistry: registry }),
      ).rejects.toThrow('redis down');

      expect(emailProvider.send).not.toHaveBeenCalled();
      expect(redis.xack).not.toHaveBeenCalled();
    });

    it('marca com texto inválido é ignorada com segurança e o envio segue normalmente', async () => {
      db.notification.findUnique.mockResolvedValue(queued);
      redis.get.mockResolvedValue('{nao-json');
      (emailProvider.send as jest.Mock).mockResolvedValue({ provider: 'smtp' });

      await processDeliveryMessage('1-10', ['notificationId', 'n10'], { db, redisClient: redis, providerRegistry: registry });

      expect(emailProvider.send).toHaveBeenCalledTimes(1);
    });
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
