import { prisma } from '../../lib/prisma';
import { redis } from '../../lib/redis';
import type { CreateNotificationInput } from './notifications.schema';

export const NOTIFICATION_DELIVERY_STREAM = 'notifications.delivery_requests';

type PrismaLike = {
  notification: {
    findUnique: (args: unknown) => Promise<any>;
    create: (args: unknown) => Promise<any>;
  };
};

type RedisLike = {
  xadd: (...args: string[]) => Promise<unknown>;
};

export class NotificationService {
  constructor(
    private readonly db: PrismaLike = prisma as unknown as PrismaLike,
    private readonly redisClient: RedisLike = redis as unknown as RedisLike,
  ) {}

  async createNotification(input: CreateNotificationInput) {
    if (input.idempotencyKey) {
      const existing = await this.db.notification.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });

      if (existing) return existing;
    }

    const notification = await this.db.notification.create({
      data: {
        channel: input.channel,
        recipient: input.recipient,
        subject: input.subject,
        body: input.body,
        templateKey: input.templateKey,
        templateData: input.templateData,
        metadata: input.metadata,
        idempotencyKey: input.idempotencyKey,
        status: 'QUEUED',
      },
    });

    await this.redisClient.xadd(
      NOTIFICATION_DELIVERY_STREAM,
      '*',
      'notificationId',
      notification.id,
      'channel',
      notification.channel,
      'queuedAt',
      new Date().toISOString(),
    );

    return notification;
  }

  async getNotification(id: string) {
    return this.db.notification.findUnique({
      where: { id },
      include: {
        deliveryAttempts: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }
}

export const notificationService = new NotificationService();
