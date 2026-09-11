import Redis from 'ioredis';
import { randomUUID } from 'crypto';
import { getInternalUserConsent } from '../lib/auth-service.client';
import { createServiceLogger, getLogContext, runWithLogContextAsync } from '../lib/logger-instance';
import { insightsService } from '../modules/insights/insights.service';
import type { InsightRequest } from '../modules/insights/insights.schema';
import { env } from '../config/env';

// Client dedicado: XREADGROUP com BLOCK não pode compartilhar conexão com o resto da app
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 });

const STREAM_IN = 'ai.insights_requests';
const STREAM_OUT = 'ai.insights_results';
const CONSUMER_GROUP = 'ai-service-insights';
const CONSUMER_NAME = `insights-worker-${process.pid}`;
const BLOCK_MS = 5000;
const logger = createServiceLogger('insights-worker');

let stopping = false;

export async function startInsightsWorker(): Promise<void> {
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
        'COUNT', '5',
        'BLOCK', BLOCK_MS,
        'STREAMS', STREAM_IN, '>',
      ) as Array<[string, Array<[string, string[]]>]> | null;

      if (!response || response.length === 0) continue;

      const [, messages] = response[0];

      for (const [messageId, fields] of messages) {
        await processInsightMessage(messageId, fields);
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

export function stopInsightsWorker(): void {
  stopping = true;
}

export async function processInsightMessage(messageId: string, fields: string[]): Promise<void> {
  const data = toRedisObject(fields);

  await runWithLogContextAsync(
    {
      correlationId: data.correlationId || randomUUID(),
      userId: data.userId,
      operation: 'process-insight-message',
    },
    async () => processInsightMessageInContext(messageId, data),
  );
}

function toRedisObject(fields: string[]): Record<string, string> {
  const data: Record<string, string> = {};

  for (let i = 0; i < fields.length; i += 2) {
    data[fields[i]] = fields[i + 1];
  }

  return data;
}

async function processInsightMessageInContext(
  messageId: string,
  data: Record<string, string>,
): Promise<void> {
  const { requestId, userId, type, context: contextJson } = data;

  if (!requestId || !userId || !type || !contextJson) {
    logger.warn({ messageId }, 'Malformed message skipped');
    await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
    return;
  }

  logger.info({ messageId, requestId, type }, 'Processing insight request');

  try {
    try {
      const consent = await getInternalUserConsent(userId);
      if (consent && !consent.aiProcessing) {
        await publishInsightResult(requestId, userId, null, type, 'User has not consented to AI processing.');
        await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
        return;
      }
    } catch (err) {
      logger.error({ err, requestId }, 'Consent check failed; publishing error and acknowledging');
      await publishInsightResult(requestId, userId, null, type, 'Não foi possível verificar o consentimento. Tente novamente.');
      await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
      return;
    }

    const context = JSON.parse(contextJson);
    const request: InsightRequest = {
      userId,
      type: type as InsightRequest['type'],
      context,
    };

    const insight = await insightsService.generateInsight(request);

    await publishInsightResult(requestId, userId, insight, type);
    await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);

    logger.info({ messageId, requestId, insightId: insight.id }, 'Insight request processed');
  } catch (err: any) {
    logger.error({ err, messageId, requestId }, 'Insight request failed');
    await publishInsightResult(requestId, userId, null, type, err.message);
    await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
  }
}

async function publishInsightResult(
  requestId: string,
  userId: string,
  insight: any,
  type: string,
  error?: string,
): Promise<void> {
  try {
    const logContext = getLogContext();
    const fields: string[] = [
      'requestId', requestId,
      'userId', userId,
      'type', type,
      'generatedAt', new Date().toISOString(),
      'correlationId', logContext.correlationId,
    ];

    if (insight) {
      fields.push('insightId', insight.id);
      fields.push('payload', JSON.stringify(insight.payload));
    }

    if (error) {
      fields.push('error', error);
    }

    await redis.xadd(STREAM_OUT, '*', ...fields);
  } catch (err) {
    logger.error({ err, requestId }, 'Failed to publish insight result');
  }
}
