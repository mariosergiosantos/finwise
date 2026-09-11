import Redis from 'ioredis';
import { randomUUID } from 'crypto';
import { env } from '../config/env';
import { createServiceLogger, getLogContext, runWithLogContextAsync } from '../lib/logger-instance';
import { prisma } from '../lib/prisma';
import { NOTIFICATION_DELIVERY_STREAM } from '../modules/notifications/notifications.service';
import { notificationProviderRegistry, NotificationProviderRegistry } from '../providers/notification-provider.registry';

const CONSUMER_GROUP = 'notification-service-delivery';
const CONSUMER_NAME = `delivery-worker-${process.pid}`;
const BLOCK_MS = 5000;
const logger = createServiceLogger('delivery-worker');

type PrismaLike = {
  notification: {
    findUnique: (args: unknown) => Promise<any>;
    update: (args: unknown) => Promise<any>;
  };
  notificationDeliveryAttempt: {
    create: (args: unknown) => Promise<any>;
  };
};

type RedisLike = {
  xgroup: (...args: string[]) => Promise<unknown>;
  xreadgroup: (...args: string[]) => Promise<Array<[string, Array<[string, string[]]>]> | null>;
  xack: (...args: string[]) => Promise<unknown>;
  xadd: (...args: string[]) => Promise<unknown>;
};

export type DeliveryWorkerDeps = {
  db?: PrismaLike;
  redisClient?: RedisLike;
  providerRegistry?: NotificationProviderRegistry;
  maxAttempts?: number;
};

const workerRedis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

/* istanbul ignore next: runtime loop; processing behavior is covered via processDeliveryMessage. */
export async function startDeliveryWorker(): Promise<void> {
  await ensureConsumerGroup(workerRedis as unknown as RedisLike);
  logger.info({ stream: NOTIFICATION_DELIVERY_STREAM, consumerGroup: CONSUMER_GROUP }, 'Worker started');

  while (true) {
    try {
      const response = await workerRedis.xreadgroup(
        'GROUP', CONSUMER_GROUP, CONSUMER_NAME,
        'COUNT', '5',
        'BLOCK', String(BLOCK_MS),
        'STREAMS', NOTIFICATION_DELIVERY_STREAM, '>',
      ) as Array<[string, Array<[string, string[]]>]> | null;

      if (!response?.length) continue;

      const [, messages] = response[0];

      for (const [messageId, fields] of messages) {
        await processDeliveryMessage(messageId, fields);
      }
    } catch (err: any) {
      if (err.message?.includes('NOGROUP')) {
        await ensureConsumerGroup(workerRedis as unknown as RedisLike);
      } else {
        logger.error({ err }, 'Read error');
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
}

/* istanbul ignore next: exercised only by the runtime worker bootstrap. */
async function ensureConsumerGroup(redisClient: RedisLike) {
  try {
    await redisClient.xgroup('CREATE', NOTIFICATION_DELIVERY_STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      logger.warn({ err }, 'Consumer group creation failed');
    }
  }
}

export async function processDeliveryMessage(
  messageId: string,
  fields: string[],
  deps: DeliveryWorkerDeps = {},
): Promise<void> {
  const data = toRedisObject(fields);

  await runWithLogContextAsync(
    {
      correlationId: data.correlationId || randomUUID(),
      operation: 'process-notification-delivery',
    },
    async () => processDeliveryMessageInContext(messageId, data, deps),
  );
}

function toRedisObject(fields: string[]): Record<string, string> {
  const data: Record<string, string> = {};

  for (let i = 0; i < fields.length; i += 2) {
    data[fields[i]] = fields[i + 1];
  }

  return data;
}

async function processDeliveryMessageInContext(
  messageId: string,
  data: Record<string, string>,
  deps: DeliveryWorkerDeps,
): Promise<void> {
  const db = deps.db ?? prisma as unknown as PrismaLike;
  const redisClient = deps.redisClient ?? workerRedis as unknown as RedisLike;
  const registry = deps.providerRegistry ?? notificationProviderRegistry;
  const maxAttempts = deps.maxAttempts ?? env.NOTIFICATION_MAX_ATTEMPTS;
  const { notificationId } = data;

  if (!notificationId) {
    logger.warn({ messageId }, 'Malformed message skipped');
    await redisClient.xack(NOTIFICATION_DELIVERY_STREAM, CONSUMER_GROUP, messageId);
    return;
  }

  const notification = await db.notification.findUnique({ where: { id: notificationId } });

  if (!notification || ['SENT', 'CANCELLED'].includes(notification.status)) {
    await redisClient.xack(NOTIFICATION_DELIVERY_STREAM, CONSUMER_GROUP, messageId);
    return;
  }

  const attemptNumber = Number(notification.attempts ?? 0) + 1;

  await db.notification.update({
    where: { id: notificationId },
    data: {
      status: 'PROCESSING',
      attempts: attemptNumber,
    },
  });

  const provider = registry.get(notification.channel);

  try {
    const result = await provider.send({
      id: notification.id,
      channel: notification.channel,
      recipient: notification.recipient,
      subject: notification.subject,
      body: notification.body,
      templateKey: notification.templateKey,
      templateData: notification.templateData,
      metadata: notification.metadata,
    });

    await db.notificationDeliveryAttempt.create({
      data: {
        notificationId,
        provider: result.provider,
        status: 'SENT',
        attemptNumber,
        metadata: result.metadata ?? (result.messageId ? { messageId: result.messageId } : undefined),
      },
    });

    await db.notification.update({
      where: { id: notificationId },
      data: {
        status: 'SENT',
        lastError: null,
        sentAt: new Date(),
      },
    });
  } catch (err: any) {
    const errorMessage = err.message || 'Notification delivery failed.';
    const shouldFail = attemptNumber >= maxAttempts;

    await db.notificationDeliveryAttempt.create({
      data: {
        notificationId,
        provider: provider.name,
        status: 'FAILED',
        attemptNumber,
        error: errorMessage,
      },
    });

    await db.notification.update({
      where: { id: notificationId },
      data: {
        status: shouldFail ? 'FAILED' : 'QUEUED',
        lastError: errorMessage,
        failedAt: shouldFail ? new Date() : null,
      },
    });

    if (!shouldFail) {
      const logContext = getLogContext();
      await redisClient.xadd(
        NOTIFICATION_DELIVERY_STREAM,
        '*',
        'notificationId',
        notificationId,
        'retryOf',
        messageId,
        'correlationId',
        logContext.correlationId,
      );
    }
  }

  await redisClient.xack(NOTIFICATION_DELIVERY_STREAM, CONSUMER_GROUP, messageId);
}
