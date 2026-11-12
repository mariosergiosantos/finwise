import { prisma } from '../../lib/prisma';
import { getLogContext } from '../../lib/logger-instance';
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

  /**
   * `requeueIfUndelivered` e usado pelo worker de intake ao reprocessar um pedido
   * reentregue: se a tentativa anterior gravou a notificacao mas caiu antes de publicar
   * o pedido de entrega, ela ficaria QUEUED para sempre. Reenfileirar e seguro porque o
   * worker de entrega ignora notificacoes ja SENT.
   */
  async createNotification(input: CreateNotificationInput, options: { requeueIfUndelivered?: boolean } = {}) {
    if (input.idempotencyKey) {
      const existing = await this.db.notification.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });

      if (existing) {
        const neverAttempted = existing.status === 'QUEUED' && !existing.attempts;
        if (options.requeueIfUndelivered && neverAttempted) await this.enqueueDelivery(existing);
        return existing;
      }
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

    await this.enqueueDelivery(notification);

    return notification;
  }

  private async enqueueDelivery(notification: { id: string; channel: string }) {
    await this.redisClient.xadd(
      NOTIFICATION_DELIVERY_STREAM,
      '*',
      'notificationId',
      notification.id,
      'channel',
      notification.channel,
      'queuedAt',
      new Date().toISOString(),
      'correlationId',
      getLogContext().correlationId,
    );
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
