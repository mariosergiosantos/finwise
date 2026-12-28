import { app } from './app';
import { env } from './config/env';
import { startCategorizationMaintenanceWorker } from './workers/categorization-maintenance.worker';
import { startBillingEventsWorker } from './workers/billing-events.worker';
import { startNetWorthSnapshotWorker } from './workers/net-worth-snapshot.worker';
import { startOpenFinanceSyncWorker } from './workers/open-finance-sync.worker';
import { startRecurringWorker } from './workers/recurring.worker';

async function bootstrap() {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`HTTP Server running on http://localhost:${env.PORT}`);

    if (env.NODE_ENV !== 'test') {
      startBillingEventsWorker().catch((err) => {
        app.log.error({ err }, '[BillingEventsWorker:core] Worker crashed unexpectedly');
      });

      startCategorizationMaintenanceWorker();

      startRecurringWorker();

      startNetWorthSnapshotWorker();

      if (env.OPEN_FINANCE_ENABLED) {
        startOpenFinanceSyncWorker().catch((err) => {
          app.log.error({ err }, '[OpenFinanceSyncWorker] Worker crashed unexpectedly');
        });
      }
    }
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

bootstrap();
