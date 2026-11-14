import { app } from './app';
import { env } from './config/env';
import { startTrialReminders } from './lib/trial-reminder.scheduler';

async function bootstrap() {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`HTTP Server running on http://localhost:${env.PORT}`);
    startTrialReminders();
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

bootstrap();
