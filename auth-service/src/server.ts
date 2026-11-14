import { app } from './app';
import { env } from './config/env';
import { startBillingEventsWorker } from './workers/billing-events.worker';
import { startPurgeWorker } from './workers/purge.worker';

async function bootstrap() {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`HTTP Server running on http://localhost:${env.PORT}`);

    if (env.NODE_ENV !== 'test') {
      startBillingEventsWorker().catch((err) => {
        app.log.error({ err }, '[BillingEventsWorker:auth] Worker crashed unexpectedly');
      });

      startPurgeWorker();
    }
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

bootstrap();
