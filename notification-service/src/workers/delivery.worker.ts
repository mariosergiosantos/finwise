import Redis from 'ioredis';
import { randomUUID } from 'crypto';
import { env } from '../config/env';
import { createServiceLogger, getLogContext, runWithLogContextAsync } from '../lib/logger-instance';
import { prisma } from '../lib/prisma';
import { NOTIFICATION_DELIVERY_STREAM } from '../modules/notifications/notifications.service';
import { notificationProviderRegistry, NotificationProviderRegistry } from '../providers/notification-provider.registry';
import { computeRetryDelayMs, scheduleDeliveryRetry, startRetryPromoter, type RetryRedis } from './delivery-retry';
import { runStreamConsumer, type StreamConsumerRedis } from './stream-consumer';

const CONSUMER_GROUP = 'notification-service-delivery';
const CONSUMER_NAME = `delivery-worker-${process.pid}`;
// Entrega tem efeito externo (envio real): so reassume uma mensagem pendente depois de
// folga suficiente para um envio lento terminar, evitando envio em dobro.
const CLAIM_MIN_IDLE_MS = 5 * 60_000;
// Marca de "ja enviado" por notificacao (IA-03): sobrevive a uma falha do banco logo apos o envio.
const SENT_MARKER_PREFIX = 'notifications.delivery_sent:';
const SENT_MARKER_TTL_SECONDS = 7 * 24 * 60 * 60;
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

type RedisLike = Pick<RetryRedis, 'zadd'> & {
  xack: (...args: string[]) => Promise<unknown>;
  get: (key: string) => Promise<string | null>;
  set: (...args: Array<string | number>) => Promise<unknown>;
};

export type DeliveryWorkerDeps = {
  db?: PrismaLike;
  redisClient?: RedisLike;
  providerRegistry?: NotificationProviderRegistry;
  maxAttempts?: number;
  /** Relogio e parametros do backoff (injetaveis nos testes). */
  now?: () => number;
  retryBaseDelayMs?: number;
  retryMaxDelayMs?: number;
};

type SentMarker = { provider: string; messageId?: string; metadata?: Record<string, unknown> };

const workerRedis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

/* istanbul ignore next: bootstrap de runtime; o processamento e coberto por processDeliveryMessage. */
export async function startDeliveryWorker(): Promise<void> {
  startRetryPromoter(workerRedis as unknown as RetryRedis, logger);

  await runStreamConsumer({
    redis: workerRedis as unknown as StreamConsumerRedis,
    stream: NOTIFICATION_DELIVERY_STREAM,
    group: CONSUMER_GROUP,
    consumer: CONSUMER_NAME,
    claimMinIdleMs: CLAIM_MIN_IDLE_MS,
    logger,
    handler: (messageId, fields) => processDeliveryMessage(messageId, fields),
  });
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

function parseSentMarker(raw: string | null | undefined): SentMarker | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<SentMarker>;
    return typeof parsed.provider === 'string' ? (parsed as SentMarker) : null;
  } catch {
    return null;
  }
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

  const sentKey = `${SENT_MARKER_PREFIX}${notificationId}`;
  // IA-03: se um envio anterior desta notificacao ja deu certo (a marca fica no Redis logo apos o
  // provedor aceitar) e so o registro no banco falhou, NAO envia de novo: so completa o registro.
  // Se o Redis nao responde, falha aqui (sem ACK) em vez de arriscar um e-mail duplicado.
  const alreadySent = parseSentMarker(await redisClient.get(sentKey));

  let attemptNumber: number;
  let sent: SentMarker;

  if (alreadySent) {
    attemptNumber = Math.max(1, Number(notification.attempts ?? 1));
    sent = alreadySent;
  } else {
    attemptNumber = Number(notification.attempts ?? 0) + 1;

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
      sent = { provider: result.provider, messageId: result.messageId, metadata: result.metadata };
    } catch (err: any) {
      await handleSendFailure({ err, db, redisClient, notificationId, messageId, attemptNumber, maxAttempts, providerName: provider.name, deps });
      await redisClient.xack(NOTIFICATION_DELIVERY_STREAM, CONSUMER_GROUP, messageId);
      return;
    }

    // Marca o envio ANTES de qualquer escrita no banco (melhor esforco: se o Redis falhar aqui,
    // seguimos para gravar o resultado em vez de perder o registro).
    try {
      await redisClient.set(sentKey, JSON.stringify(sent), 'EX', SENT_MARKER_TTL_SECONDS);
    } catch (err) {
      logger.warn({ err, notificationId }, 'Could not store the sent marker');
    }
  }

  await db.notificationDeliveryAttempt.create({
    data: {
      notificationId,
      provider: sent.provider,
      status: 'SENT',
      attemptNumber,
      metadata: sent.metadata ?? (sent.messageId ? { messageId: sent.messageId } : undefined),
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

  await redisClient.xack(NOTIFICATION_DELIVERY_STREAM, CONSUMER_GROUP, messageId);
}

async function handleSendFailure(input: {
  err: any;
  db: PrismaLike;
  redisClient: RedisLike;
  notificationId: string;
  messageId: string;
  attemptNumber: number;
  maxAttempts: number;
  providerName: string;
  deps: DeliveryWorkerDeps;
}): Promise<void> {
  const { err, db, redisClient, notificationId, messageId, attemptNumber, maxAttempts, providerName, deps } = input;
  const errorMessage = err?.message || 'Notification delivery failed.';
  const shouldFail = attemptNumber >= maxAttempts;

  await db.notificationDeliveryAttempt.create({
    data: {
      notificationId,
      provider: providerName,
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
    // IA-02: a proxima tentativa espera o atraso exponencial (fila de espera no Redis, promovida
    // ao stream por `startRetryPromoter`); antes ela voltava na hora e as tentativas se esgotavam
    // em milissegundos. O agendamento vem antes do XACK: se cair entre os dois, a mensagem e reassumida.
    await scheduleDeliveryRetry(
      redisClient,
      { notificationId, retryOf: messageId, correlationId: getLogContext().correlationId },
      computeRetryDelayMs(attemptNumber, deps.retryBaseDelayMs, deps.retryMaxDelayMs),
      deps.now?.(),
    );
  }
}
