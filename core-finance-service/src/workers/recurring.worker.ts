import { createServiceLogger } from '../lib/logger-instance';
import { recurringService, type RecurringService } from '../modules/recurring/recurring.service';

const logger = createServiceLogger('RecurringWorker');

const INTERVAL_MS = 60 * 60 * 1000;
/** Primeira rodada logo depois do boot: deploys frequentes nao devem atrasar o lancamento do dia. */
const STARTUP_DELAY_MS = 60 * 1000;

let timer: ReturnType<typeof setInterval> | undefined;
let startupTimer: ReturnType<typeof setTimeout> | undefined;
let running = false;

/** Uma rodada; nunca sobrepoe a anterior e nunca lanca. */
export async function runRecurringTransactions(service: Pick<RecurringService, 'runDue'> = recurringService): Promise<void> {
  if (running) return;
  running = true;

  try {
    const { rules, generated } = await service.runDue();
    if (generated > 0) {
      logger.info({ rules, generated }, 'Lancamentos fixos e parcelados gerados');
    }
  } catch (error) {
    logger.error({ error: error instanceof Error ? error.message : String(error) }, 'Erro na rodada de lancamentos fixos');
  } finally {
    running = false;
  }
}

/** De hora em hora: a data de vencimento e por dia, entao uma rodada perdida se recupera na seguinte. */
export function startRecurringWorker(): void {
  if (timer) return;
  timer = setInterval(() => void runRecurringTransactions(), INTERVAL_MS);
  timer.unref();
  startupTimer = setTimeout(() => void runRecurringTransactions(), STARTUP_DELAY_MS);
  startupTimer.unref();
}

export function stopRecurringWorker(): void {
  if (timer) clearInterval(timer);
  if (startupTimer) clearTimeout(startupTimer);
  timer = undefined;
  startupTimer = undefined;
}
