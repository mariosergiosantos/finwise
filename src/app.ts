import fastify from 'fastify';
import multipart from '@fastify/multipart';
import jwt from '@fastify/jwt';
import cors from '@fastify/cors';
import { env } from './config/env';

// Importação das rotas
import { authRoutes } from './modules/auth/auth.routes';
import { transactionRoutes } from './modules/transactions/transaction.routes';
import { invoiceRoutes } from './modules/invoices/invoice.routes';
import { analyticsRoutes } from './modules/analytics/analytics.routes';

export const app = fastify({
  logger: env.NODE_ENV === 'development'
});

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

// Health API
app.get('/health', async () => {
  return { status: 'ok', timestamp: new Date().toISOString() };
});

// Registro de rotas de domínio
app.register(authRoutes, { prefix: '/auth' });
app.register(transactionRoutes, { prefix: '/transactions' });
app.register(invoiceRoutes, { prefix: '/invoices' });
app.register(analyticsRoutes, { prefix: '/analytics' });

app.setErrorHandler((error, _, reply) => {
  const err = error as any;
  if (err.validation) {
    return reply.status(400).send({ message: 'Validation Error', errors: err.validation });
  }
  
  if (env.NODE_ENV !== 'production') {
    app.log.error(error);
  }

  return reply.status(500).send({ message: 'Internal Server Error' });
});
