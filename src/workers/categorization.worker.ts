import { redis } from '../lib/redis';
import { getInternalUserConsent } from '../lib/auth-service.client';
import { billingFeatureGateClient } from '../lib/billing-service.client';
import { categorizationService } from '../modules/categorization/categorization.service';

const STREAM_IN = 'ai.categorization_requests';
const STREAM_OUT = 'ai.categorization_results';
const CONSUMER_GROUP = 'ai-service-categorization';
const CONSUMER_NAME = `ai-worker-${process.pid}`;
const BLOCK_MS = 5000;

/**
 * Worker que consome mensagens de categorização do Redis Stream.
 *
 * Contrato de entrada (ai.categorization_requests):
 *   requestId     — UUID da requisição para correlação
 *   userId        — UUID do usuário
 *   transactions  — JSON.stringify([{ description, amount, date?, type? }])
 *   categories    — JSON.stringify([{ id, name, parent_id? }])
 *
 * Contrato de saída (ai.categorization_results):
 *   requestId     — mesmo UUID recebido
 *   userId        — mesmo userId recebido
 *   results       — JSON.stringify([CategorizedResult])
 *   processedAt   — ISO timestamp
 *   error?        — mensagem de erro se falhou
 */
export async function startCategorizationWorker(): Promise<void> {
  // Criar consumer group se não existir
  try {
    await redis.xgroup('CREATE', STREAM_IN, CONSUMER_GROUP, '$', 'MKSTREAM');
    console.info(`[CategorizationWorker] Consumer group '${CONSUMER_GROUP}' created on stream '${STREAM_IN}'`);
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      console.warn(`[CategorizationWorker] xgroup CREATE error: ${err.message}`);
    }
  }

  console.info(`[CategorizationWorker] Started | stream=${STREAM_IN} group=${CONSUMER_GROUP} consumer=${CONSUMER_NAME}`);

  // Loop principal de consumo
  while (true) {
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
        // Stream foi recriado — recriar o grupo
        try {
          await redis.xgroup('CREATE', STREAM_IN, CONSUMER_GROUP, '$', 'MKSTREAM');
        } catch {}
      } else {
        console.error('[CategorizationWorker] Read error:', err.message);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
}

async function processCategorizationMessage(messageId: string, fields: string[]): Promise<void> {
  // Redis retorna fields como array plano: [key1, val1, key2, val2, ...]
  const data: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) {
    data[fields[i]] = fields[i + 1];
  }

  const { requestId, userId, transactions: transactionsJson, categories: categoriesJson } = data;

  if (!requestId || !userId || !transactionsJson || !categoriesJson) {
    console.warn(`[CategorizationWorker] Malformed message ${messageId} — skipping`);
    await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
    return;
  }

  console.info(`[CategorizationWorker] Processing requestId=${requestId} userId=${userId}`);

  try {
    const transactions = JSON.parse(transactionsJson);
    const categories = JSON.parse(categoriesJson);

    // Verificar consentimento
    try {
      const consent = await getInternalUserConsent(userId);
      if (consent && !consent.aiProcessing) {
        await publishResult(requestId, userId, [], 'User has not consented to AI processing.');
        await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
        return;
      }
    } catch (err: any) {
      console.warn(`[CategorizationWorker] Consent check failed (fail-open): ${err.message}`);
    }

    // Verificar feature gate
    try {
      const hasAccess = await billingFeatureGateClient.hasFeatureAccess(userId, 'AI_CATEGORIZATION');
      if (!hasAccess) {
        await publishResult(requestId, userId, [], 'AI categorization not available on current plan.');
        await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);
        return;
      }
    } catch (err: any) {
      console.warn(`[CategorizationWorker] Feature gate check failed (fail-open): ${err.message}`);
    }

    // Processar categorização
    const results = await categorizationService.categorizeTransactionsBatch(transactions, userId, categories);

    await publishResult(requestId, userId, results);
    await redis.xack(STREAM_IN, CONSUMER_GROUP, messageId);

    console.info(`[CategorizationWorker] Done requestId=${requestId} count=${results.length}`);
  } catch (err: any) {
    console.error(`[CategorizationWorker] Error processing requestId=${requestId}: ${err.message}`);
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
    const fields: string[] = [
      'requestId', requestId,
      'userId', userId,
      'results', JSON.stringify(results),
      'processedAt', new Date().toISOString(),
    ];

    if (error) {
      fields.push('error', error);
    }

    await redis.xadd(STREAM_OUT, '*', ...fields);
  } catch (err: any) {
    console.error(`[CategorizationWorker] Failed to publish result for requestId=${requestId}: ${err.message}`);
  }
}
