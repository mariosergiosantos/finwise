import { env } from '../../config/env';
import { createServiceLogger } from '../../lib/logger-instance';
import { chatRepository, type ChatRepository } from './chat.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
const logger = createServiceLogger('chat-cleanup');

/** Primeira limpeza logo apos o boot: deploys mais frequentes que 24h nunca chegariam ao intervalo. */
const STARTUP_DELAY_MS = 6 * 60 * 1000;

let timer: ReturnType<typeof setInterval> | undefined;
let startupTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Retencao do historico do chat (LGPD: minimizacao): apaga conversas sem mensagem nova ha mais de
 * `AI_CHAT_RETENTION_DAYS`. Idempotente, entao varias instancias podem rodar sem coordenacao.
 */
export async function runChatCleanup(
  retentionDays: number = env.AI_CHAT_RETENTION_DAYS,
  repo: ChatRepository = chatRepository,
  now: Date = new Date(),
): Promise<number> {
  try {
    const removed = await repo.deleteInactiveSince(new Date(now.getTime() - retentionDays * DAY_MS));
    logger.info({ removed, retentionDays }, 'Historico do chat limpo');
    return removed;
  } catch (error) {
    logger.error({ error: error instanceof Error ? error.message : String(error) }, 'Falha ao limpar o historico do chat');
    return 0;
  }
}

export function startChatCleanup(): void {
  if (timer) return;
  timer = setInterval(() => void runChatCleanup(), DAY_MS);
  timer.unref();
  startupTimer = setTimeout(() => void runChatCleanup(), STARTUP_DELAY_MS);
  startupTimer.unref();
}

export function stopChatCleanup(): void {
  if (timer) clearInterval(timer);
  if (startupTimer) clearTimeout(startupTimer);
  timer = undefined;
  startupTimer = undefined;
}
