import { app } from './app';
import { env } from './config/env';
import { startCategorizationWorker } from './workers/categorization.worker';
import { startInsightsWorker } from './workers/insights.worker';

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

      app.log.info('Redis Stream workers started: ai.categorization_requests, ai.insights_requests');
    }
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

bootstrap();
