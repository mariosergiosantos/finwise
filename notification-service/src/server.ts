import { app } from './app';
import { env } from './config/env';
import { startDeliveryWorker } from './workers/delivery.worker';
import { startIntakeWorker } from './workers/intake.worker';

async function start() {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`HTTP Server running on http://localhost:${env.PORT}`);

    if (env.NOTIFICATION_WORKERS_ENABLED) {
      startDeliveryWorker().catch((err) => {
        app.log.error(err, '[DeliveryWorker] Fatal error - worker stopped');
      });
      startIntakeWorker().catch((err) => {
        app.log.error(err, '[IntakeWorker] Fatal error - worker stopped');
      });
      app.log.info('Redis Stream workers started: notifications.requests, notifications.delivery_requests');
    }
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

start();
