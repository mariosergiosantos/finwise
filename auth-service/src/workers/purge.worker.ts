import { createServiceLogger } from '../lib/logger-instance';
import { purgeService, type PurgeService } from '../modules/privacy/purge.service';

const logger = createServiceLogger('PurgeWorker');

const INTERVAL_MS = 60 * 60 * 1000;
/** Primeira rodada logo depois do boot: deploys frequentes nao devem atrasar um apagamento ja vencido. */
const STARTUP_DELAY_MS = 2 * 60 * 1000;

let timer: ReturnType<typeof setInterval> | undefined;
let startupTimer: ReturnType<typeof setTimeout> | undefined;
let running = false;

/** Uma rodada; nunca sobrepoe a anterior e nunca lanca. */
export async function runPurge(service: Pick<PurgeService, 'runDue' | 'purgeExpiredExports'> = purgeService): Promise<void> {
  if (running) return;
  running = true;

  try {
    const { due, purged, failed } = await service.runDue();
    if (due > 0) logger.info({ due, purged, failed }, 'Rodada de apagamento definitivo concluida');

    const expiredExports = await service.purgeExpiredExports();
    if (expiredExports > 0) logger.info({ expiredExports }, 'Arquivos de exportacao vencidos removidos');
  } catch (error) {
    logger.error({ error: error instanceof Error ? error.message : String(error) }, 'Erro na rodada de apagamento definitivo');
  } finally {
    running = false;
  }
}

/** De hora em hora: o prazo vence por dia, entao uma rodada perdida se recupera na seguinte. */
export function startPurgeWorker(): void {
  if (timer) return;
  timer = setInterval(() => void runPurge(), INTERVAL_MS);
  timer.unref();
  startupTimer = setTimeout(() => void runPurge(), STARTUP_DELAY_MS);
  startupTimer.unref();
}

export function stopPurgeWorker(): void {
  if (timer) clearInterval(timer);
  if (startupTimer) clearTimeout(startupTimer);
  timer = undefined;
  startupTimer = undefined;
}
