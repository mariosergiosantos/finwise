import { getOpenFinance } from '../modules/open-finance/open-finance.container';
import { processPendingEvents } from '../modules/open-finance/open-finance.inbox';

const POLL_INTERVAL_MS = 5_000;
const RECONCILE_INTERVAL_MS = 60 * 60 * 1000;

let running = false;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Consome o inbox em Postgres em vez de Redis Streams: aqui uma falha nao pode perder o
 * evento, e o mesmo laco serve de agendador para a reconciliacao, que o servico nao tinha.
 */
export async function startOpenFinanceSyncWorker(): Promise<void> {
  running = true;
  const { sync } = getOpenFinance();
  // Ja na subida: reinicios frequentes nao podem adiar a leitura indefinidamente.
  let nextReconcileAt = Date.now();

  while (running) {
    try {
      const processed = await processPendingEvents(sync);

      if (Date.now() >= nextReconcileAt) {
        nextReconcileAt = Date.now() + RECONCILE_INTERVAL_MS;
        await sync.reconcile();
      }

      // Havendo fila, segue direto; so espera quando nao ha trabalho.
      if (processed === 0) await wait(POLL_INTERVAL_MS);
    } catch (error) {
      console.error('[OpenFinanceSyncWorker] erro no ciclo:', error instanceof Error ? error.message : error);
      await wait(POLL_INTERVAL_MS);
    }
  }
}

export function stopOpenFinanceSyncWorker(): void {
  running = false;
}
