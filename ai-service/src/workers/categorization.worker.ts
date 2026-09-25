import Redis from 'ioredis';
import { randomUUID } from 'crypto';
import { getInternalUserConsent } from '../lib/auth-service.client';
import { billingFeatureGateClient } from '../lib/billing-service.client';
import { FEATURE_KEYS } from '../lib/feature-keys';
import { createServiceLogger, getLogContext, runWithLogContextAsync } from '../lib/logger-instance';
import { categorizationService } from '../modules/categorization/categorization.service';
import { env } from '../config/env';

// Client dedicado: XREADGROUP com BLOCK não pode compartilhar conexão com o resto da app
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 });

const STREAM_IN = 'ai.categorization_requests';
const STREAM_OUT = 'ai.categorization_results';
const CONSUMER_GROUP = 'ai-service-categorization';
const CONSUMER_NAME = `ai-worker-${process.pid}`;
const BLOCK_MS = 5000;
const logger = createServiceLogger('categorization-worker');

let stopping = false;

export async function startCategorizationWorker(): Promise<void> {
  stopping = false;

  try {
    await redis.xgroup('CREATE', STREAM_IN, CONSUMER_GROUP, '$', 'MKSTREAM');
    logger.info({ stream: STREAM_IN, consumerGroup: CONSUMER_GROUP }, 'Consumer group created');
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      logger.warn({ err }, 'Consumer group creation failed');
    }
  }

  logger.info({ stream: STREAM_IN, consumerGroup: CONSUMER_GROUP, consumer: CONSUMER_NAME }, 'Worker started');

  while (!stopping) {
    try {
      const response = await redis.xreadgroup(
        'GROUP', CONSUMER_GROUP, CONSUMER_NAME,
        'COUNT', '10',
        'BLOCK', BLOCK_MS,
        'STREAMS', STREAM_IN, '>',
      ) as Array<[string, Array<[string, string[]]>]> | null;

      if (!response || response.length === 0) continue;

      const [, messages] = response[0];

      for (const [messageId, fields] of messages) {
        await processCategorizationMessage(messageId, fields);
      }
    } catch (err: any) {
      if (err.message?.includes('NOGROUP')) {
        try {
          await redis.xgroup('CREATE', STREAM_IN, CONSUMER_GROUP, '$', 'MKSTREAM');
        } catch (groupError) {
          logger.warn({ err: groupError }, 'Consumer group recreation failed');
        }
      } else {
        logger.error({ err }, 'Read error');
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
}

export function stopCategorizationWorker(): void {
  stopping = true;
}

export async function processCategorizationMessage(messageId: string, fields: string[]): Promise<void> {
  const data = toRedisObject(fields);

  await runWithLogContextAsync(
    {
      correlationId: data.correlationId || randomUUID(),
      userId: data.userId,
      operation: 'process-categorization-message',
    },
    async () => processCategorizationMessageInContext(messageId, data),
  );
}

function toRedisObject(fields: string[]): Record<string, string> {
  const data: Record<string, string> = {};

  for (let i = 0; i < fields.length; i += 2) {
    data[fields[i]] = fields[i + 1];
  }

  return data;
}

async function processCategorizationMessageInContext(
  messageId: string,
  data: Record<string, string>,
): Promise<void> {
  const { requestId, userId, transactions: transactionsJson, categories: categoriesJson } = data;

  if (!requestId || !userId || !transactionsJson || !categoriesJson) {
    logger.warn({ messageId }, 'Malformed message skipped');
    await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
    return;
  }

  logger.info({ messageId, requestId }, 'Processing categorization request');

  try {
    const transactions = JSON.parse(transactionsJson);
    const categories = JSON.parse(categoriesJson);

    try {
      const consent = await getInternalUserConsent(userId);
      if (consent && !consent.aiProcessing) {
        await publishResult(requestId, userId, [], 'User has not consented to AI processing.');
        await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
        return;
      }
    } catch (err) {
      logger.error({ err, requestId }, 'Consent check failed; publishing error and acknowledging');
      await publishResult(requestId, userId, [], 'Não foi possível verificar o consentimento. Tente novamente.');
      await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
      return;
    }

    try {
      const hasAccess = await billingFeatureGateClient.hasFeatureAccess(userId, FEATURE_KEYS.AI_CATEGORIZATION);
      if (!hasAccess) {
        await publishResult(requestId, userId, [], 'AI categorization not available on current plan.');
        await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
        return;
      }
    } catch (err) {
      logger.warn({ err, requestId }, 'Feature gate check failed; continuing fail-open');
    }

    const results = await categorizationService.categorizeTransactionsBatch(transactions, userId, categories);

    await publishResult(requestId, userId, results);
    await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);

    logger.info({ messageId, requestId, count: results.length }, 'Categorization request processed');
  } catch (err: any) {
    logger.error({ err, messageId, requestId }, 'Categorization request failed');
    await publishResult(requestId, userId, [], err.message);
    await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
  }
}

async function publishResult(
  requestId: string,
  userId: string,
  results: unknown[],
  error?: string,
): Promise<void> {
  try {
    const logContext = getLogContext();
    const fields: string[] = [
      'requestId', requestId,
      'userId', userId,
      'results', JSON.stringify(results),
      'processedAt', new Date().toISOString(),
      'correlationId', logContext.correlationId,
    ];

    if (error) {
      fields.push('error', error);
    }

    await redis.xadd(STREAM_OUT, '*', ...fields);
  } catch (err) {
    logger.error({ err, requestId }, 'Failed to publish categorization result');
  }
}
