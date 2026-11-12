import Redis from 'ioredis';
import { randomUUID } from 'crypto';
import { env } from '../config/env';
import { verifyInternalMessage } from '../lib/internal-jwt';
import { createServiceLogger, runWithLogContextAsync } from '../lib/logger-instance';
import { NOTIFICATION_SENDERS } from '../modules/notifications/notification-senders';
import { createNotificationBodySchema } from '../modules/notifications/notifications.schema';
import { notificationService, NotificationService } from '../modules/notifications/notifications.service';
import { runStreamConsumer, type StreamConsumerRedis } from './stream-consumer';

/**
 * Stream de entrada: os servicos produtores publicam aqui em vez de chamar
 * POST /internal/notifications. Contrato dos campos:
 *   issuer        nome do servico emissor
 *   payload       JSON no formato de `createNotificationBodySchema`
 *   signature     Ed25519 (base64url) de `notificationRequestSigningInput(issuer, payload)`
 *   correlationId opcional, propagado para os logs
 */
export const NOTIFICATION_REQUEST_STREAM = 'notifications.requests';
export const INTAKE_CONSUMER_GROUP = 'notification-service-intake';
const CONSUMER_NAME = `intake-worker-${process.pid}`;
// Gravar o pedido e idempotente (idempotencyKey), entao reassumir cedo e seguro.
const CLAIM_MIN_IDLE_MS = 60_000;
const logger = createServiceLogger('intake-worker');

type RedisLike = {
  xack: (...args: string[]) => Promise<unknown>;
  xdel: (...args: string[]) => Promise<unknown>;
};

export type IntakeWorkerDeps = {
  redisClient?: RedisLike;
  service?: Pick<NotificationService, 'createNotification'>;
  redelivered?: boolean;
};

const workerRedis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

/** O stream entra na assinatura para que ela nao valha em outro contexto. */
export function notificationRequestSigningInput(issuer: string, payload: string): string {
  return `${NOTIFICATION_REQUEST_STREAM}\n${issuer}\n${payload}`;
}

/* istanbul ignore next: bootstrap de runtime; o processamento e coberto por processIntakeMessage. */
export async function startIntakeWorker(): Promise<void> {
  await runStreamConsumer({
    redis: workerRedis as unknown as StreamConsumerRedis,
    stream: NOTIFICATION_REQUEST_STREAM,
    group: INTAKE_CONSUMER_GROUP,
    consumer: CONSUMER_NAME,
    claimMinIdleMs: CLAIM_MIN_IDLE_MS,
    logger,
    handler: (messageId, fields, { redelivered }) => processIntakeMessage(messageId, fields, { redelivered }),
  });
}

export async function processIntakeMessage(
  messageId: string,
  fields: string[],
  deps: IntakeWorkerDeps = {},
): Promise<void> {
  const data: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) {
    data[fields[i]] = fields[i + 1];
  }

  await runWithLogContextAsync(
    { correlationId: data.correlationId || randomUUID(), operation: 'process-notification-request' },
    async () => processIntakeMessageInContext(messageId, data, deps),
  );
}

async function processIntakeMessageInContext(
  messageId: string,
  data: Record<string, string>,
  deps: IntakeWorkerDeps,
): Promise<void> {
  const redisClient = deps.redisClient ?? (workerRedis as unknown as RedisLike);
  const service = deps.service ?? notificationService;
  const { issuer, payload, signature } = data;

  // Pedido confirmado sai do stream: sem isso ele cresceria sem limite. Um descarte
  // (pedido invalido) tambem e confirmado — reentregar nao o tornaria valido.
  const settle = async () => {
    await redisClient.xack(NOTIFICATION_REQUEST_STREAM, INTAKE_CONSUMER_GROUP, messageId);
    await redisClient.xdel(NOTIFICATION_REQUEST_STREAM, messageId);
  };

  if (!issuer || !payload || !signature) {
    logger.warn({ messageId }, 'Malformed notification request discarded');
    return settle();
  }

  const authentic =
    NOTIFICATION_SENDERS.includes(issuer) &&
    verifyInternalMessage(issuer, notificationRequestSigningInput(issuer, payload), signature);

  if (!authentic) {
    logger.warn({ messageId, issuer }, 'Notification request with untrusted issuer or signature discarded');
    return settle();
  }

  // A assinatura ja cobre `payload`, entao o JSON.parse nao falha para um emissor
  // legitimo; um JSON invalido cai no mesmo descarte do schema (safeParse de undefined).
  const parsed = createNotificationBodySchema.safeParse(safeJsonParse(payload));

  if (!parsed.success) {
    logger.warn(
      { messageId, issuer, invalidFields: parsed.error.issues.map((issue) => issue.path.join('.')) },
      'Invalid notification request discarded',
    );
    return settle();
  }

  // Falha aqui (banco ou Redis fora) propaga sem XACK: o pedido volta por reentrega.
  await service.createNotification(parsed.data, { requeueIfUndelivered: deps.redelivered === true });
  await settle();
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}
