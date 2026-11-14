import { createServiceLogger } from './logger-instance';
import { transactionCacheService } from './transaction-cache.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_DAYS = 180;
const logger = createServiceLogger('cache-cleanup');

/** Primeira limpeza logo apos o boot: deploys mais frequentes que 24h nunca chegariam ao intervalo. */
const STARTUP_DELAY_MS = 5 * 60 * 1000;

let timer: ReturnType<typeof setInterval> | undefined;
let startupTimer: ReturnType<typeof setTimeout> | undefined;

export async function runCacheCleanup(): Promise<number> {
  try {
    const removed = await transactionCacheService.cleanup(RETENTION_DAYS);
    logger.info({ removed, retentionDays: RETENTION_DAYS }, 'Cache de categorizacao limpo');
    return removed;
  } catch (error) {
    logger.error({ error: error instanceof Error ? error.message : String(error) }, 'Falha ao limpar o cache de categorizacao');
    return 0;
  }
}

/** `cleanup()` existia sem agendador: o cache so crescia. Roda no boot (com atraso) e depois a cada dia. */
export function startCacheCleanup(): void {
  if (timer) return;
  timer = setInterval(() => void runCacheCleanup(), DAY_MS);
  timer.unref();
  startupTimer = setTimeout(() => void runCacheCleanup(), STARTUP_DELAY_MS);
  startupTimer.unref();
}

export function stopCacheCleanup(): void {
  if (timer) clearInterval(timer);
  if (startupTimer) clearTimeout(startupTimer);
  timer = undefined;
  startupTimer = undefined;
}
