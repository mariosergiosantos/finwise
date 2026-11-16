import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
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
import { redis } from './lib/redis';
import { logContextPlugin } from './middlewares/log-context';
import { requestLoggerPlugin } from './middlewares/request-logger';
import { chatRoutes } from './modules/chat/chat.routes';
import { categorizationRoutes } from './modules/categorization/categorization.routes';
import { financialInsightsRoutes } from './modules/financial-insights/financial-insight.routes';
import { userDataRoutes } from './modules/user-data/user-data.routes';
import { financialInsightsPublicRoutes } from './modules/financial-insights/financial-insight.public-routes';
import { insightsRoutes } from './modules/insights/insights.routes';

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

setLogger(app.log);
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
});

app.register(rateLimit, {
  global: false,
  // Achado 13 (pentest 2026-09-26): o bypass so depende deste flag explicito, nunca
  // de NODE_ENV diretamente (ver src/config/env.ts).
  allowList: env.RATE_LIMIT_DISABLED ? () => true : undefined,
});

app.register(swagger, {
  openapi: {
    openapi: '3.0.3',
    info: {
      title: 'FinWise AI Service',
      description: 'Serviço de IA: categorização de transações, insights financeiros e parsing de faturas. Comunicação via Redis Streams (async) e HTTP (sync interno).',
      version: '1.0.0',
    },
    servers: [
      { url: 'http://localhost:3004', description: 'Local Development' },
    ],
    tags: [
      { name: 'Health', description: 'Status e saúde do serviço' },
      { name: 'Financial Insights', description: 'Insights financeiros gerados por IA (autenticação JWT)' },
      { name: 'AI Chat', description: 'Chat com os dados do usuário, com consulta por ferramentas (autenticação JWT)' },
      { name: 'Internal - Categorization', description: 'Endpoints internos de categorização (service-to-service)' },
      { name: 'Internal - Insights', description: 'Endpoints internos de insights (service-to-service)' },
      { name: 'Internal - Financial Insights', description: 'Endpoints internos de insights financeiros (service-to-service)' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Token JWT do usuário',
        },
        serviceToken: {
          type: 'apiKey',
          in: 'header',
          name: 'x-service-token',
          description: 'Token service-to-service',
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

// ─── Health Check ────────────────────────────────────────────────────────────

app.get('/health', {
  schema: {
    tags: ['Health'],
    summary: 'Health check do ai-service',
  },
}, async () => {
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
    service: 'ai-service',
    timestamp: new Date().toISOString(),
    redis: redisStatus,
  };
});

// ─── Rotas Públicas (JWT) ────────────────────────────────────────────────────

app.register(financialInsightsPublicRoutes, { prefix: '/ai-insights' });
app.register(chatRoutes, { prefix: '/ai-chat' });

// ─── Rotas Internas ───────────────────────────────────────────────────────────

app.register(categorizationRoutes, { prefix: '/internal' });
app.register(insightsRoutes, { prefix: '/internal' });
app.register(financialInsightsRoutes, { prefix: '/internal' });
app.register(userDataRoutes, { prefix: '/internal' });

// ─── Error Handler ────────────────────────────────────────────────────────────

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
    });
  }

  app.log.error(error);

  return reply.status(500).send({ message: 'Internal Server Error' });
});
