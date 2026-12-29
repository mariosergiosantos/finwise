import { createServiceLogger } from '../lib/logger-instance';
import { netWorthService, type NetWorthService } from '../modules/net-worth/net-worth.service';

const logger = createServiceLogger('NetWorthSnapshotWorker');

const INTERVAL_MS = 60 * 60 * 1000;
const STARTUP_DELAY_MS = 90 * 1000;

let timer: ReturnType<typeof setInterval> | undefined;
let startupTimer: ReturnType<typeof setTimeout> | undefined;
let running = false;

/** Uma rodada; nunca sobrepoe a anterior e nunca lanca. */
export async function runNetWorthSnapshot(
  service: Pick<NetWorthService, 'captureCurrentMonth'> = netWorthService,
): Promise<void> {
  if (running) return;
  running = true;

  try {
    const { captured } = await service.captureCurrentMonth();
    logger.debug({ captured }, 'Patrimonio do mes gravado');
  } catch (error) {
    logger.error({ error: error instanceof Error ? error.message : String(error) }, 'Erro ao gravar o patrimonio do mes');
  } finally {
    running = false;
  }
}

/** De hora em hora: a ultima rodada do mes cai a menos de uma hora da virada. */
export function startNetWorthSnapshotWorker(): void {
  if (timer) return;
  timer = setInterval(() => void runNetWorthSnapshot(), INTERVAL_MS);
  timer.unref();
  startupTimer = setTimeout(() => void runNetWorthSnapshot(), STARTUP_DELAY_MS);
  startupTimer.unref();
}

export function stopNetWorthSnapshotWorker(): void {
  if (timer) clearInterval(timer);
  if (startupTimer) clearTimeout(startupTimer);
  timer = undefined;
  startupTimer = undefined;
}
