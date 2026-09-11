import { app } from './app';
import { env } from './config/env';

app.listen({ port: env.PORT, host: '0.0.0.0' }, (err, address) => {
  if (err) {
    app.log.error(err);
    process.exit(1);
  }
  app.log.info(`🔐 admin-service rodando em ${address}`);
  app.log.info('⚠️  Este serviço NÃO deve ser exposto pelo gateway público');
});
