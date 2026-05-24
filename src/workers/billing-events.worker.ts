import { billingFeatureGateClient } from '../lib/billing-service.client';
import { redis } from '../lib/redis';

const STREAM = 'billing.plan_updated';
const CONSUMER_GROUP = 'core-finance-billing-events';
const CONSUMER_NAME = `core-finance-worker-${process.pid}`;
const BLOCK_MS = 5000;

export async function startBillingEventsWorker(): Promise<void> {
  try {
    await redis.xgroup('CREATE', STREAM, CONSUMER_GROUP, '$', 'MKSTREAM');
    console.info(`[BillingEventsWorker:core] Consumer group '${CONSUMER_GROUP}' created on '${STREAM}'`);
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      console.warn(`[BillingEventsWorker:core] xgroup CREATE warning: ${err.message}`);
    }
  }

  console.info(`[BillingEventsWorker:core] Started | stream=${STREAM} group=${CONSUMER_GROUP} consumer=${CONSUMER_NAME}`);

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
        console.error(
          '[BillingEventsWorker:core] Erro no loop:',
          err instanceof Error ? err.message : String(err),
        );
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
}

export async function processBillingEvent(messageId: string, fields: string[]): Promise<void> {
  const parsed = parseFields(fields);
  const userId = parsed['userId'];

  if (!userId) {
    console.warn('[BillingEventsWorker:core] Mensagem sem userId, ignorando', messageId);
    await redis.xack(STREAM, CONSUMER_GROUP, messageId);
    return;
  }

  try {
    await billingFeatureGateClient.invalidateCache(userId);
    console.info(`[BillingEventsWorker:core] Cache invalidado userId=${userId}`);
  } catch (err) {
    console.error(
      '[BillingEventsWorker:core] Falha ao invalidar cache:',
      err instanceof Error ? err.message : String(err),
    );
  }

  await redis.xack(STREAM, CONSUMER_GROUP, messageId);
}

function parseFields(fields: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i + 1 < fields.length; i += 2) {
    result[fields[i]] = fields[i + 1];
  }
  return result;
}
