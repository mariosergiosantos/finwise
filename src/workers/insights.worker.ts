import { redis } from '../lib/redis';
import { getInternalUserConsent } from '../lib/auth-service.client';
import { insightsService } from '../modules/insights/insights.service';
import type { InsightRequest } from '../modules/insights/insights.schema';

const STREAM_IN = 'ai.insights_requests';
const STREAM_OUT = 'ai.insights_results';
const CONSUMER_GROUP = 'ai-service-insights';
const CONSUMER_NAME = `insights-worker-${process.pid}`;
const BLOCK_MS = 5000;

/**
 * Worker que consome requisições de insights do Redis Stream.
 *
 * Contrato de entrada (ai.insights_requests):
 *   requestId  — UUID da requisição
 *   userId     — UUID do usuário
 *   type       — spending_pattern | budget_alert | savings_opportunity | invoice_summary
 *   context    — JSON.stringify({ ... })
 *
 * Contrato de saída (ai.insights_results):
 *   requestId    — mesmo UUID recebido
 *   userId       — mesmo userId
 *   insightId    — ID do insight persistido
 *   type         — tipo do insight
 *   payload      — JSON.stringify(InsightPayload)
 *   generatedAt  — ISO timestamp
 *   error?       — mensagem de erro se falhou
 */
export async function startInsightsWorker(): Promise<void> {
  try {
    await redis.xgroup('CREATE', STREAM_IN, CONSUMER_GROUP, '$', 'MKSTREAM');
    console.info(`[InsightsWorker] Consumer group '${CONSUMER_GROUP}' created on stream '${STREAM_IN}'`);
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      console.warn(`[InsightsWorker] xgroup CREATE error: ${err.message}`);
    }
  }

  console.info(`[InsightsWorker] Started | stream=${STREAM_IN} group=${CONSUMER_GROUP} consumer=${CONSUMER_NAME}`);

  while (true) {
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
        } catch {}
      } else {
        console.error('[InsightsWorker] Read error:', err.message);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
}

async function processInsightMessage(messageId: string, fields: string[]): Promise<void> {
  const data: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) {
    data[fields[i]] = fields[i + 1];
  }

  const { requestId, userId, type, context: contextJson } = data;

  if (!requestId || !userId || !type || !contextJson) {
    console.warn(`[InsightsWorker] Malformed message ${messageId} — skipping`);
    await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
    return;
  }

  console.info(`[InsightsWorker] Processing requestId=${requestId} userId=${userId} type=${type}`);

  try {
    // Verificar consentimento aiProcessing
    try {
      const consent = await getInternalUserConsent(userId);
      if (consent && !consent.aiProcessing) {
        await publishInsightResult(requestId, userId, null, type, 'User has not consented to AI processing.');
        await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
        return;
      }
    } catch (err: any) {
      console.warn(`[InsightsWorker] Consent check failed (fail-open): ${err.message}`);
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

    console.info(`[InsightsWorker] Done requestId=${requestId} insightId=${insight.id}`);
  } catch (err: any) {
    console.error(`[InsightsWorker] Error processing requestId=${requestId}: ${err.message}`);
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
    const fields: string[] = [
      'requestId', requestId,
      'userId', userId,
      'type', type,
      'generatedAt', new Date().toISOString(),
    ];

    if (insight) {
      fields.push('insightId', insight.id);
      fields.push('payload', JSON.stringify(insight.payload));
    }

    if (error) {
      fields.push('error', error);
    }

    await redis.xadd(STREAM_OUT, '*', ...fields);
  } catch (err: any) {
    console.error(`[InsightsWorker] Failed to publish result for requestId=${requestId}: ${err.message}`);
  }
}
