import fastify from 'fastify';
import multipart from '@fastify/multipart';
import jwt from '@fastify/jwt';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env';
import { pinoConfig } from './config/logger';
import { requestLoggerPlugin } from './middlewares/request-logger';
import { logContextPlugin } from './middlewares/log-context';
import { setLogger } from './lib/logger-instance';
import { 
  serializerCompiler, 
  validatorCompiler, 
  ZodTypeProvider 
} from 'fastify-type-provider-zod';

// Importacao das rotas
import { authRoutes } from './modules/auth/auth.routes';
import { transactionRoutes } from './modules/transactions/transaction.routes';
import { invoiceRoutes } from './modules/invoices/invoice.routes';
import { analyticsRoutes } from './modules/analytics/analytics.routes';
import { investmentRoutes } from './modules/investments/investment.routes';
import { financingRoutes } from './modules/financings/financing.routes';

export const app = fastify({
  logger: pinoConfig
}).withTypeProvider<ZodTypeProvider>();

app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);

// Inicializa logger global
setLogger(app.log as any);

// Registra plugins principais
app.register(cors, {
  origin: true, // Permite qualquer origem em desenvolvimento
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
});

app.register(multipart, {
  limits: {
    fileSize: 10 * 1024 * 1024 // Limite de 10MB
  }
});

app.register(jwt, {
  secret: env.JWT_SECRET
});

app.register(rateLimit, {
  global: false,
  errorResponseBuilder: function (request, context) {
    return {
      statusCode: 429,
      error: 'Too Many Requests',
      message: `Muitas requisições. Tente novamente em: ${context.after}`
    }
  }
});

// Plugin de logging de requisições
app.register(requestLoggerPlugin);

// Plugin de contexto de logging (correlationId, userId, etc)
app.register(logContextPlugin);

// Health API
app.get('/health', async () => {
  return { status: 'ok', timestamp: new Date().toISOString() };
});

// Registro de rotas de dominio
app.register(authRoutes, { prefix: '/auth' });
app.register(transactionRoutes, { prefix: '/transactions' });
app.register(invoiceRoutes, { prefix: '/invoices' });
app.register(analyticsRoutes, { prefix: '/analytics' });
app.register(investmentRoutes, { prefix: '/investments' });
app.register(financingRoutes, { prefix: '/financings' });

app.setErrorHandler((error, _, reply) => {
  const err = error as any;
  if (err.validation) {
    return reply.status(400).send({ message: 'Validation Error', errors: err.validation });
  }
  
  if (err.statusCode) {
    return reply.status(err.statusCode).send(err);
  }

  if (env.NODE_ENV !== 'production') {
    app.log.error(error);
  }

  return reply.status(500).send({ message: 'Internal Server Error' });
});
