import { NotificationService, NOTIFICATION_DELIVERY_STREAM } from './notifications.service';

describe('NotificationService', () => {
  const db = {
    notification: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  };
  const redis = {
    xadd: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns an existing notification when idempotencyKey already exists', async () => {
    const existing = { id: 'existing-id', status: 'QUEUED' };
    db.notification.findUnique.mockResolvedValue(existing);
    const service = new NotificationService(db, redis);

    const result = await service.createNotification({
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Hello',
      body: 'Body',
      idempotencyKey: 'same-request',
    });

    expect(result).toBe(existing);
    expect(db.notification.create).not.toHaveBeenCalled();
    expect(redis.xadd).not.toHaveBeenCalled();
  });

  it('creates a notification and publishes a delivery request', async () => {
    db.notification.findUnique.mockResolvedValue(null);
    db.notification.create.mockResolvedValue({
      id: '35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      channel: 'EMAIL',
      status: 'QUEUED',
    });
    redis.xadd.mockResolvedValue('stream-id');
    const service = new NotificationService(db, redis);

    const result = await service.createNotification({
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Hello',
      body: 'Body',
      metadata: { source: 'test' },
      idempotencyKey: 'new-request',
    });

    expect(result.status).toBe('QUEUED');
    expect(db.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        channel: 'EMAIL',
        recipient: 'user@test.com',
        subject: 'Hello',
        body: 'Body',
        metadata: { source: 'test' },
        idempotencyKey: 'new-request',
        status: 'QUEUED',
      }),
    });
    expect(redis.xadd).toHaveBeenCalledWith(
      NOTIFICATION_DELIVERY_STREAM,
      '*',
      'notificationId',
      '35c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      'channel',
      'EMAIL',
      'queuedAt',
      expect.any(String),
    );
  });

  it('creates a notification without checking idempotency when no key is provided', async () => {
    db.notification.create.mockResolvedValue({
      id: '55c8ac1f-455d-4bf4-8d69-5c0f8cb28484',
      channel: 'PUSH',
      status: 'QUEUED',
    });
    redis.xadd.mockResolvedValue('stream-id');
    const service = new NotificationService(db, redis);

    await service.createNotification({
      channel: 'PUSH',
      recipient: 'device-token',
      body: 'Body',
    });

    expect(db.notification.findUnique).not.toHaveBeenCalled();
    expect(db.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        channel: 'PUSH',
        idempotencyKey: undefined,
      }),
    });
  });

  it('gets a notification with delivery attempts', async () => {
    const notification = { id: 'n1', deliveryAttempts: [] };
    db.notification.findUnique.mockResolvedValue(notification);
    const service = new NotificationService(db, redis);

    await expect(service.getNotification('n1')).resolves.toBe(notification);
    expect(db.notification.findUnique).toHaveBeenCalledWith({
      where: { id: 'n1' },
      include: {
        deliveryAttempts: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  });
});
