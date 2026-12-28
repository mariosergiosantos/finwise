import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import fastify from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { env } from './config/env';
import { setLogger } from './lib/logger-instance';
import { rateLimitErrorResponse } from './lib/rate-limit-error';
import { redis } from './lib/redis';
import { logContextPlugin } from './middlewares/log-context';
import { requestLoggerPlugin } from './middlewares/request-logger';
import { analyticsRoutes } from './modules/analytics/analytics.routes';
import { aiToolsRoutes } from './modules/ai-tools/ai-tools.routes';
import { internalSyncRoutes } from './modules/internal/internal-sync.routes';
import { internalUserDataRoutes } from './modules/internal/internal-user-data.routes';
import { internalAdminCategoriesRoutes } from './modules/internal/internal-admin-categories.routes';
import { budgetRoutes } from './modules/budgets/budget.routes';
import { usageRoutes } from './modules/usage/usage.routes';
import { accountRoutes } from './modules/accounts/account.routes';
import { institutionRoutes } from './modules/institutions/institution.routes';
import { financingRoutes } from './modules/financings/financing.routes';
import { goalRoutes } from './modules/goals/goal.routes';
import { investmentRoutes } from './modules/investments/investment.routes';
import { categoryRoutes } from './modules/categories/category.routes';
import { importedFileRoutes } from './modules/imported-files/imported-file.routes';
import { invoiceRoutes } from './modules/invoices/invoice.routes';
import { internalOpenFinanceRoutes, openFinanceRoutes } from './modules/open-finance/open-finance.routes';
import { recurringRoutes } from './modules/recurring/recurring.routes';
import { reconciliationRoutes } from './modules/reconciliation/reconciliation.routes';
import { refundRoutes } from './modules/refunds/refund.routes';
import { transactionRoutes } from './modules/transactions/transaction.routes';
import { transferSuggestionRoutes } from './modules/transfer-detection/transfer-suggestions.routes';

export const app = fastify({
  // Atrás do gateway nginx o socket é sempre o IP do gateway. Confiar só no salto
  // 0 (o próprio gateway) faz o req.ip, e com ele o rate limit por IP, usar o
  // último elemento do X-Forwarded-For, que o gateway anexa: o cliente não
  // consegue forjá-lo. (Equivale a `trustProxy: 1`, que a tipagem não aceita.)
  trustProxy: (_address: string, hop: number) => hop === 0,
  logger: env.NODE_ENV !== 'test',
}).withTypeProvider<ZodTypeProvider>();

app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);

// O client sempre manda Content-Type: application/json, mesmo em requisicoes sem corpo
// (DELETE, POST de acao sem payload). O parser default do Fastify rejeita corpo vazio
// com 400 antes de chegar na rota; tratamos como {} nesse caso, igual auth-service/admin-service.
app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
  if (!body || body === '') {
    return done(null, {});
  }

  try {
    done(null, JSON.parse(body as string));
  } catch (error: any) {
    error.statusCode = 400;
    done(error);
  }
});
setLogger(app.log as any);

app.register(logContextPlugin);
app.register(requestLoggerPlugin);

app.register(helmet);

app.register(jwt, {
  secret: env.JWT_SECRET,
  sign: { expiresIn: '15m' },
});

const corsOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);

app.register(cors, {
  origin: corsOrigins.includes('*') ? true : corsOrigins,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  // Sem isto o navegador (origem diferente, como no dev) nao deixa o app ler o nome do arquivo
  // nem o aviso de exportacao truncada.
  exposedHeaders: ['Content-Disposition', 'X-Export-Truncated'],
});

app.register(multipart, {
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
});

app.register(rateLimit, {
  global: false,
  errorResponseBuilder: rateLimitErrorResponse,
  // Achado 13 (pentest 2026-09-26): o bypass so depende deste flag explicito, nunca
  // de NODE_ENV diretamente (ver src/config/env.ts).
  allowList: env.RATE_LIMIT_DISABLED ? () => true : undefined,
});

app.register(swagger, {
  openapi: {
    openapi: '3.0.3',
    info: {
      title: 'FinWise Core Finance Service',
      description: 'Servico financeiro central: categorias, orcamentos, importacoes e transacoes.',
      version: '1.0.0',
    },
    servers: [
      { url: 'http://localhost:3002', description: 'Local Development' },
    ],
    tags: [
      { name: 'Transactions', description: 'Gestao de transacoes financeiras' },
      { name: 'Invoices', description: 'Importacao e parse de faturas' },
      { name: 'Analytics', description: 'BI, regras financeiras e insights de IA' },
      { name: 'Categories', description: 'Gestao de categorias' },
      { name: 'Budgets', description: 'Gestao de orcamentos' },
      { name: 'Accounts', description: 'Gestao de contas e cartoes' },
      { name: 'Goals', description: 'Gestao de metas financeiras' },
      { name: 'Investments', description: 'Gestao de investimentos' },
      { name: 'Financings', description: 'Gestao de financiamentos' },
      { name: 'Open Finance', description: 'Conexoes bancarias via Pluggy' },
      { name: 'Imported Files', description: 'Historico de importacoes financeiras' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  },
  transform: jsonSchemaTransform,
});

app.register(swaggerUi, {
  routePrefix: '/docs',
  uiConfig: {
    docExpansion: 'list',
    deepLinking: true,
    persistAuthorization: true,
  },
});

app.get('/health', async () => {
  let redisStatus = 'skipped';

  if (env.NODE_ENV !== 'test') {
    try {
      await redis.ping();
      redisStatus = 'ok';
    } catch {
      redisStatus = 'unavailable';
    }
  }

  return {
    status: 'ok',
    service: 'core-finance-service',
    timestamp: new Date().toISOString(),
    redis: redisStatus,
  };
});

app.register(categoryRoutes, { prefix: '/categories' });
app.register(budgetRoutes, { prefix: '/budgets' });
app.register(usageRoutes, { prefix: '/usage' });
app.register(accountRoutes, { prefix: '/accounts' });
app.register(institutionRoutes, { prefix: '/institutions' });
app.register(goalRoutes, { prefix: '/goals' });
app.register(investmentRoutes, { prefix: '/investments' });
app.register(financingRoutes, { prefix: '/financings' });
app.register(importedFileRoutes, { prefix: '/imported-files' });
app.register(transactionRoutes, { prefix: '/transactions' });
app.register(refundRoutes, { prefix: '/transactions' });
app.register(transferSuggestionRoutes, { prefix: '/transactions/transfer-suggestions' });
app.register(recurringRoutes, { prefix: '/transactions/recurring' });
app.register(reconciliationRoutes, { prefix: '/transactions/reconciliation' });
app.register(invoiceRoutes, { prefix: '/invoices' });
app.register(analyticsRoutes, { prefix: '/analytics' });
app.register(internalSyncRoutes, { prefix: '/internal/sync' });
app.register(aiToolsRoutes, { prefix: '/internal/ai-tools' });
app.register(internalUserDataRoutes, { prefix: '/internal/users' });
app.register(internalAdminCategoriesRoutes, { prefix: '/internal/admin/categories' });

// Com a flag desligada as rotas nao existem: o front recebe 404 e nao mostra a funcionalidade.
if (env.OPEN_FINANCE_ENABLED) {
  app.register(openFinanceRoutes, { prefix: '/open-finance' });
  app.register(internalOpenFinanceRoutes, { prefix: '/internal/open-finance' });
}

app.setErrorHandler((error, _request, reply) => {
  const err = error as any;

  if (err.validation) {
    return reply.status(400).send({ message: 'Validation Error', errors: err.validation });
  }

  // ZodError thrown inside controllers (outside route schema) — return 400 not 500
  if (err.name === 'ZodError' || err.issues) {
    return reply.status(400).send({ message: 'Validation Error', errors: err.issues ?? err.errors });
  }

  if (err.statusCode) {
    return reply.status(err.statusCode).send({
      message: err.message || 'Request Error',
      // Codigo estavel de negocio (ex.: CONNECTED_ACCOUNT_MANUAL_ENTRY) para o cliente nao depender so do status.
      ...(typeof err.errorCode === 'string' ? { code: err.errorCode } : {}),
    });
  }

  app.log.error(error);

  return reply.status(500).send({ message: 'Internal Server Error' });
});
