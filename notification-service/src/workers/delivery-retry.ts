import { env } from '../config/env';
import type { ContextualLogger } from '../lib/logger';
import { NOTIFICATION_DELIVERY_STREAM } from '../modules/notifications/notifications.service';

/**
 * Fila de espera das tentativas de entrega (IA-02). Antes, uma falha reenfileirava o pedido na
 * hora e as 3 tentativas gastavam-se em milissegundos: uma queda curta do SMTP perdia o e-mail.
 * Agora a tentativa seguinte fica num sorted set (score = instante devido) e so volta ao stream
 * `notifications.delivery_requests` depois do atraso exponencial.
 */
export const NOTIFICATION_RETRY_ZSET = 'notifications.delivery_retry';

const PROMOTE_INTERVAL_MS = 5_000;
const PROMOTE_BATCH = 50;

export type RetryRedis = {
  zadd: (...args: Array<string | number>) => Promise<unknown>;
  zrangebyscore: (...args: Array<string | number>) => Promise<string[]>;
  zrem: (...args: string[]) => Promise<number>;
  xadd: (...args: string[]) => Promise<unknown>;
};

export type RetryLogger = Pick<ContextualLogger, 'warn' | 'error'>;

export type RetryEntry = { notificationId: string; correlationId: string; retryOf: string };

/** Atraso antes da proxima tentativa: base * 2^(tentativa-1), com teto. */
export function computeRetryDelayMs(
  failedAttempt: number,
  baseMs: number = env.NOTIFICATION_RETRY_BASE_DELAY_MS,
  maxMs: number = env.NOTIFICATION_RETRY_MAX_DELAY_MS,
): number {
  const exponent = Math.max(0, failedAttempt - 1);
  return Math.min(maxMs, baseMs * 2 ** exponent);
}

export async function scheduleDeliveryRetry(
  redis: Pick<RetryRedis, 'zadd'>,
  entry: RetryEntry,
  delayMs: number,
  now: number = Date.now(),
): Promise<void> {
  await redis.zadd(NOTIFICATION_RETRY_ZSET, now + delayMs, JSON.stringify(entry));
}

function parseEntry(member: string): RetryEntry | null {
  try {
    const parsed = JSON.parse(member) as Partial<RetryEntry>;
    if (typeof parsed.notificationId !== 'string' || !parsed.notificationId) return null;
    return {
      notificationId: parsed.notificationId,
      correlationId: typeof parsed.correlationId === 'string' ? parsed.correlationId : '',
      retryOf: typeof parsed.retryOf === 'string' ? parsed.retryOf : '',
    };
  } catch {
    return null;
  }
}

/**
 * Move para o stream as tentativas cujo prazo venceu. O `ZREM` decide quem promove (so quem o
 * removeu publica), entao varias instancias do servico nao duplicam o pedido; se o `XADD` falhar,
 * a entrada volta para a fila e a proxima rodada tenta de novo.
 */
export async function promoteDueRetries(redis: RetryRedis, logger: RetryLogger, now: number = Date.now()): Promise<number> {
  const due = await redis.zrangebyscore(NOTIFICATION_RETRY_ZSET, '-inf', now, 'LIMIT', 0, PROMOTE_BATCH);
  let promoted = 0;

  for (const member of due) {
    const entry = parseEntry(member);

    if (!(await redis.zrem(NOTIFICATION_RETRY_ZSET, member))) continue;

    if (!entry) {
      logger.warn({}, 'Malformed retry entry dropped');
      continue;
    }

    try {
      await redis.xadd(
        NOTIFICATION_DELIVERY_STREAM,
        '*',
        'notificationId',
        entry.notificationId,
        'retryOf',
        entry.retryOf,
        'correlationId',
        entry.correlationId,
      );
      promoted++;
    } catch (err) {
      logger.error({ err, notificationId: entry.notificationId }, 'Retry promotion failed; rescheduled');
      await redis.zadd(NOTIFICATION_RETRY_ZSET, now + PROMOTE_INTERVAL_MS, member);
    }
  }

  return promoted;
}

/* istanbul ignore next: loop de runtime; a promocao e coberta por promoteDueRetries. */
export function startRetryPromoter(redis: RetryRedis, logger: RetryLogger): NodeJS.Timeout {
  let running = false;

  const timer = setInterval(() => {
    if (running) return;
    running = true;
    promoteDueRetries(redis, logger)
      .catch((err) => logger.error({ err }, 'Retry promoter failed'))
      .finally(() => {
        running = false;
      });
  }, PROMOTE_INTERVAL_MS);

  timer.unref();
  return timer;
}
