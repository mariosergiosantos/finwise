import Redis from 'ioredis';
import { billingFeatureGateClient } from '../lib/billing-service.client';
import { createServiceLogger, runWithLogContextAsync } from '../lib/logger-instance';
import { env } from '../config/env';

/**
 * Consome `billing.plan_updated` e apaga o cache de features do usuário, para que
 * o gate dos insights (POST /ai-insights/generate) veja o plano novo na hora.
 * Cópia de core-finance-service/src/workers/billing-events.worker.ts com grupo próprio:
 * os dois serviços apagam a mesma chave no Redis compartilhado, mas o ai-service não
 * pode depender de o core-finance estar no ar para o upgrade valer.
 * Semântica de ack (xack mesmo em erro) igual à dos demais workers; a revisão
 * está registrada como "fora desta entrega" no plano da Fase 5.
 */

// Client dedicado: XREADGROUP com BLOCK não pode compartilhar conexão com o resto da app
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 });

const STREAM = 'billing.plan_updated';
const CONSUMER_GROUP = 'ai-service-billing-events';
const CONSUMER_NAME = `ai-service-billing-worker-${process.pid}`;
const BLOCK_MS = 5000;
const logger = createServiceLogger('billing-events-worker');

export async function startBillingEventsWorker(): Promise<void> {
  try {
    await redis.xgroup('CREATE', STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
    logger.info({ stream: STREAM, consumerGroup: CONSUMER_GROUP }, 'Consumer group created');
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      logger.warn({ err }, 'xgroup CREATE warning');
    }
  }

  logger.info({ stream: STREAM, consumerGroup: CONSUMER_GROUP, consumer: CONSUMER_NAME }, 'Worker started');

  while (true) {
    try {
      const response = (await redis.xreadgroup(
        'GROUP',
        CONSUMER_GROUP,
        CONSUMER_NAME,
        'COUNT',
        '10',
        'BLOCK',
        BLOCK_MS,
        'STREAMS',
        STREAM,
        '>',
      )) as Array<[string, Array<[string, string[]]>]> | null;

      if (!response || response.length === 0) continue;

      const [, messages] = response[0];

      for (const [messageId, fields] of messages) {
        await processBillingEvent(messageId, fields);
      }
    } catch (err: any) {
      if (err.message?.includes('NOGROUP')) {
        try {
          await redis.xgroup('CREATE', STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
        } catch {
          // ignora BUSYGROUP
        }
      } else {
        logger.error({ err }, 'Worker loop error');
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
}

export async function processBillingEvent(messageId: string, fields: string[]): Promise<void> {
  const parsed = parseFields(fields);
  const userId = parsed['userId'];
  const correlationId = parsed['correlationId'];

  await runWithLogContextAsync({ correlationId, userId, operation: 'billing.plan_updated' }, async () => {
    if (!userId) {
      logger.warn({ messageId }, 'Message without userId ignored');
      await redis.xack(STREAM, CONSUMER_GROUP, messageId);
      return;
    }

    try {
      await billingFeatureGateClient.invalidateCache(userId);
      logger.info({ messageId, userId }, 'Feature gate cache invalidated');
    } catch (err) {
      logger.error({ err, messageId, userId }, 'Failed to invalidate feature gate cache');
    }

    await redis.xack(STREAM, CONSUMER_GROUP, messageId);
  });
}

function parseFields(fields: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i + 1 < fields.length; i += 2) {
    result[fields[i]] = fields[i + 1];
  }
  return result;
}
