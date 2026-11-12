import type { ContextualLogger } from '../lib/logger';

export type StreamMessage = [id: string, fields: string[]];

export type StreamConsumerRedis = {
  xgroup: (...args: string[]) => Promise<unknown>;
  xreadgroup: (...args: string[]) => Promise<unknown>;
  xautoclaim: (...args: string[]) => Promise<unknown>;
};

export type StreamMessageHandler = (
  messageId: string,
  fields: string[],
  meta: { redelivered: boolean },
) => Promise<void>;

export type StreamConsumerOptions = {
  redis: StreamConsumerRedis;
  stream: string;
  group: string;
  consumer: string;
  handler: StreamMessageHandler;
  logger: Pick<ContextualLogger, 'info' | 'warn' | 'error'>;
  /** Tempo sem XACK apos o qual a mensagem de um consumidor (morto ou travado) e reassumida. */
  claimMinIdleMs: number;
  batchSize?: number;
  blockMs?: number;
};

const DEFAULT_BATCH_SIZE = 5;
const DEFAULT_BLOCK_MS = 5000;
const CLAIM_INTERVAL_MS = 30_000;
const ERROR_BACKOFF_MS = 1000;

/**
 * Cria o consumer group a partir do inicio do stream (`0`), nao de `$`: pedidos
 * publicados antes do primeiro boot deste servico tambem precisam ser consumidos.
 */
export async function ensureConsumerGroup(options: StreamConsumerOptions): Promise<void> {
  try {
    await options.redis.xgroup('CREATE', options.stream, options.group, '0', 'MKSTREAM');
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      options.logger.warn({ err }, 'Consumer group creation failed');
    }
  }
}

/**
 * Reassume mensagens entregues mas nunca confirmadas (processo caiu ou o handler falhou
 * antes do XACK). Sem isso elas ficariam na lista de pendentes para sempre — o loop
 * principal so le mensagens novas (`>`).
 */
export async function claimStaleMessages(options: StreamConsumerOptions): Promise<StreamMessage[]> {
  const claimed: StreamMessage[] = [];
  let cursor = '0-0';

  do {
    const [nextCursor, entries] = (await options.redis.xautoclaim(
      options.stream,
      options.group,
      options.consumer,
      String(options.claimMinIdleMs),
      cursor,
      'COUNT',
      String(options.batchSize ?? DEFAULT_BATCH_SIZE),
    )) as [string, Array<StreamMessage | null>];

    for (const entry of entries) {
      if (entry?.[1]) claimed.push(entry);
    }
    cursor = nextCursor;
  } while (cursor !== '0-0');

  return claimed;
}

export async function readNewMessages(options: StreamConsumerOptions): Promise<StreamMessage[]> {
  const response = (await options.redis.xreadgroup(
    'GROUP', options.group, options.consumer,
    'COUNT', String(options.batchSize ?? DEFAULT_BATCH_SIZE),
    'BLOCK', String(options.blockMs ?? DEFAULT_BLOCK_MS),
    'STREAMS', options.stream, '>',
  )) as Array<[string, StreamMessage[]]> | null;

  return response?.[0]?.[1] ?? [];
}

/**
 * Uma falha no handler nao interrompe o lote: a mensagem fica sem XACK e volta por
 * `claimStaleMessages`, enquanto as demais seguem sendo processadas.
 */
export async function dispatchMessages(
  messages: StreamMessage[],
  redelivered: boolean,
  options: StreamConsumerOptions,
): Promise<void> {
  for (const [messageId, fields] of messages) {
    try {
      await options.handler(messageId, fields, { redelivered });
    } catch (err) {
      options.logger.error({ err, messageId, stream: options.stream }, 'Message processing failed; will be redelivered');
    }
  }
}

/* istanbul ignore next: loop de runtime; cada passo e coberto pelas funcoes acima. */
export async function runStreamConsumer(options: StreamConsumerOptions): Promise<void> {
  await ensureConsumerGroup(options);
  options.logger.info({ stream: options.stream, consumerGroup: options.group }, 'Worker started');

  let nextClaimAt = 0;

  while (true) {
    try {
      if (Date.now() >= nextClaimAt) {
        nextClaimAt = Date.now() + CLAIM_INTERVAL_MS;
        await dispatchMessages(await claimStaleMessages(options), true, options);
      }

      await dispatchMessages(await readNewMessages(options), false, options);
    } catch (err: any) {
      if (err.message?.includes('NOGROUP')) {
        await ensureConsumerGroup(options);
      } else {
        options.logger.error({ err }, 'Read error');
        await new Promise((resolve) => setTimeout(resolve, ERROR_BACKOFF_MS));
      }
    }
  }
}
