import { app } from './app';
import { env } from './config/env';
import { startCategorizationWorker } from './workers/categorization.worker';
import { startInsightsWorker } from './workers/insights.worker';
import { startBillingEventsWorker } from './workers/billing-events.worker';
import { startCacheCleanup } from './lib/cache-cleanup';
import { startChatCleanup } from './modules/chat/chat-cleanup';

async function bootstrap() {
  try {
    // Iniciar servidores HTTP
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`HTTP Server running on http://localhost:${env.PORT}`);

    // Iniciar workers Redis Streams em background (não bloqueiam o event loop HTTP)
    if (env.NODE_ENV !== 'test') {
      startCategorizationWorker().catch((err) => {
        app.log.error(err, '[CategorizationWorker] Fatal error — worker stopped');
      });

      startInsightsWorker().catch((err) => {
        app.log.error(err, '[InsightsWorker] Fatal error — worker stopped');
      });

      startBillingEventsWorker().catch((err) => {
        app.log.error(err, '[BillingEventsWorker] Fatal error — worker stopped');
      });

      startCacheCleanup();
      startChatCleanup();

      app.log.info('Redis Stream workers started: ai.categorization_requests, ai.insights_requests, billing.plan_updated');
    }
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

bootstrap();
