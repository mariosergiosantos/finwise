import { CategorizationMaintenanceService } from '../modules/categorization/categorization-maintenance.service';

const INTERVAL_MS = 10 * 60 * 1000;

let timer: ReturnType<typeof setInterval> | undefined;
let running = false;

/** Uma rodada; nunca sobrepoe a anterior e nunca lanca. */
export async function runCategorizationMaintenance(service = new CategorizationMaintenanceService()): Promise<void> {
  if (running) return;
  running = true;

  try {
    const result = await service.runOnce();
    if (result.keysFilled > 0 || result.categorized > 0) {
      console.info(`[CategorizationMaintenance] chaves=${result.keysFilled} categorizadas=${result.categorized}`);
    }
  } catch (error) {
    console.error('[CategorizationMaintenance] erro na rodada:', error instanceof Error ? error.message : error);
  } finally {
    running = false;
  }
}

export function startCategorizationMaintenanceWorker(): void {
  if (timer) return;
  timer = setInterval(() => void runCategorizationMaintenance(), INTERVAL_MS);
  timer.unref();
  void runCategorizationMaintenance();
}

export function stopCategorizationMaintenanceWorker(): void {
  if (timer) clearInterval(timer);
  timer = undefined;
}
