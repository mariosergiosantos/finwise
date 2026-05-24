import fastify from 'fastify';
import multipart from '@fastify/multipart';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import helmet from '@fastify/helmet';
import metrics from 'fastify-metrics';
import { env } from './config/env';
import { pinoConfig } from './config/logger';
import { requestLoggerPlugin } from './middlewares/request-logger';
import { logContextPlugin } from './middlewares/log-context';
import { setLogger } from './lib/logger-instance';
import { 
  serializerCompiler, 
  validatorCompiler, 
  jsonSchemaTransform,
  ZodTypeProvider 
} from 'fastify-type-provider-zod';

// Importacao das rotas
import { redis } from './lib/redis';
import { authRoutes } from './modules/auth/auth.routes';
import { transactionRoutes } from './modules/transactions/transaction.routes';
import { invoiceRoutes } from './modules/invoices/invoice.routes';
import { analyticsRoutes } from './modules/analytics/analytics.routes';
import { investmentRoutes } from './modules/investments/investment.routes';
import { financingRoutes } from './modules/financings/financing.routes';
import { budgetRoutes } from './modules/budgets/budget.routes';
import { importedFileRoutes } from './modules/imported-files/imported-file.routes';
import { categoryRoutes } from './modules/categories/category.routes';
import { institutionRoutes } from './modules/institutions/institution.routes';
import { privacyRoutes } from './modules/privacy/privacy.routes';
import { subscriptionRoutes } from './modules/subscriptions/subscription.routes';

export const app = fastify({
  logger: pinoConfig
}).withTypeProvider<ZodTypeProvider>();

app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);

// Permite corpos vazios para Content-Type application/json
app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
  if (!body || body === '') {
    return done(null, {});
  }
  try {
    const json = JSON.parse(body as string);
    done(null, json);
  } catch (err: any) {
    err.statusCode = 400;
    done(err);
  }
});

// Inicializa logger global
setLogger(app.log as any);

// Registra plugins principais
app.register(helmet);

app.register(require('@fastify/jwt'), {
  secret: env.JWT_SECRET,
  sign: { expiresIn: '15m' }
});

const corsOrigins = env.CORS_ORIGIN.split(',').map(origin => origin.trim()).filter(Boolean);
const corsOrigin = corsOrigins.includes('*') ? true : corsOrigins;

app.decorate('authenticate', async (request: any, reply: any) => {
  try {
    await request.jwtVerify();
    const decoded = request.user as any;
    request.user = {
      sub: decoded.sub || decoded.id,
      email: decoded.email
    };
  } catch (err) {
    reply.status(401).send({ message: 'Unauthorized' });
  }
});

app.register(cors, {
  origin: corsOrigin,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
});

app.register(multipart, {
  limits: {
    fileSize: 10 * 1024 * 1024 // Limite de 10MB
  }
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

// OpenAPI / Swagger — documentação automática da API
app.register(swagger, {
  openapi: {
    openapi: '3.0.3',
    info: {
      title: 'FinWise Hub API',
      description: 'API de gestão financeira pessoal com IA — FinWise Hub Backend',
      version: '1.0.0',
    },
    servers: [
      { url: 'http://localhost:3333', description: 'Local Development' },
    ],
    tags: [
      { name: 'Auth', description: 'Autenticação e registro de usuários' },
      { name: 'Transactions', description: 'Gestão de transações financeiras' },
      { name: 'Invoices', description: 'Importação e parse de faturas (PDF/CSV)' },
      { name: 'Analytics', description: 'BI, regras financeiras e insights de IA' },
      { name: 'Investments', description: 'CRUD de investimentos' },
      { name: 'Financings', description: 'CRUD de financiamentos e parcelas' },
      { name: 'Categories', description: 'Gestão de categorias e subcategorias' },
      { name: 'Institutions', description: 'Gestão de instituições financeiras do usuário' },
      { name: 'Privacy', description: 'Consentimentos LGPD, exportação e exclusão de dados' },
      { name: 'Subscriptions', description: 'Planos de assinatura, trial e grupo familiar' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Token JWT obtido via POST /auth/login'
        }
      }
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

// Métricas Prometheus
app.register(metrics, { 
  endpoint: '/metrics',
  routeMetrics: {
    enabled: true,
    registeredRoutesOnly: false
  }
});

// Plugin de logging de requisições
app.register(requestLoggerPlugin);

// Plugin de contexto de logging (correlationId, userId, etc)
app.register(logContextPlugin);

// Health API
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
  return { status: 'ok', timestamp: new Date().toISOString(), redis: redisStatus };
});

// Registro de rotas de dominio
app.register(authRoutes, { prefix: '/auth' });
app.register(transactionRoutes, { prefix: '/transactions' });
app.register(invoiceRoutes, { prefix: '/invoices' });
app.register(analyticsRoutes, { prefix: '/analytics' });
app.register(investmentRoutes, { prefix: '/investments' });
app.register(financingRoutes, { prefix: '/financings' });
app.register(budgetRoutes, { prefix: '/budgets' });
app.register(importedFileRoutes, { prefix: '/imported-files' });
app.register(categoryRoutes, { prefix: '/categories' });
app.register(institutionRoutes, { prefix: '/institutions' });
app.register(privacyRoutes);
app.register(subscriptionRoutes);

app.setErrorHandler((error, _, reply) => {
  const err = error as any;
  if (err.validation) {
    return reply.status(400).send({ message: 'Validation Error', errors: err.validation });
  }

  if (err.statusCode === 429) {
    return reply.status(429).send({
      statusCode: 429,
      error: 'Too Many Requests',
      message: err.message || 'Too Many Requests',
    });
  }
  
  if (err.statusCode) {
    return reply.status(err.statusCode).send({
      message: err.message || 'Request Error',
    });
  }

  if (env.NODE_ENV !== 'production') {
    app.log.error(error);
  }

  return reply.status(500).send({ message: 'Internal Server Error' });
});
