import { sendTrialEndedNotices, sendTrialEndingReminders } from '../modules/billing/trial-reminder.service';
import { createServiceLogger } from './logger-instance';

const HOUR_MS = 60 * 60 * 1000;
/** Primeira rodada logo após o boot, para deploys frequentes não adiarem o aviso. */
const STARTUP_DELAY_MS = 2 * 60 * 1000;

const logger = createServiceLogger('TrialReminderScheduler');

let timer: ReturnType<typeof setInterval> | undefined;
let startupTimer: ReturnType<typeof setTimeout> | undefined;

export async function runTrialReminders(): Promise<void> {
  try {
    await sendTrialEndingReminders();
  } catch (error) {
    logger.error({ error: error instanceof Error ? error.message : String(error) }, 'Falha ao enviar lembretes de fim do teste');
  }
  // Independente do lembrete: a falha de um não pode impedir o outro.
  try {
    await sendTrialEndedNotices();
  } catch (error) {
    logger.error({ error: error instanceof Error ? error.message : String(error) }, 'Falha ao enviar avisos de teste terminado');
  }
}

/** De hora em hora. A janela é de 48h, então uma rodada perdida não faz ninguém ficar sem aviso. */
export function startTrialReminders(): void {
  if (timer) return;
  timer = setInterval(() => void runTrialReminders(), HOUR_MS);
  timer.unref();
  startupTimer = setTimeout(() => void runTrialReminders(), STARTUP_DELAY_MS);
  startupTimer.unref();
}

export function stopTrialReminders(): void {
  if (timer) clearInterval(timer);
  if (startupTimer) clearTimeout(startupTimer);
  timer = undefined;
  startupTimer = undefined;
}
