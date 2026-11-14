import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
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
import { pinoConfig } from './config/logger';
import { setLogger } from './lib/logger-instance';
import { redis } from './lib/redis';
import { logContextPlugin } from './middlewares/log-context';
import { requestLoggerPlugin } from './middlewares/request-logger';
import { notificationRoutes } from './modules/notifications/notifications.routes';
import { subjectDataRoutes } from './modules/subject-data/subject-data.routes';

export const app = fastify({
  logger: pinoConfig,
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

const corsOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);

app.register(cors, {
  origin: corsOrigins.includes('*') ? true : corsOrigins,
  methods: ['GET', 'POST', 'OPTIONS'],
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
      title: 'FinWise Notification Service',
      description: 'Servico interno de notificacoes por e-mail, SMS, WhatsApp e push.',
      version: '1.0.0',
    },
    servers: [
      { url: 'http://localhost:3006', description: 'Local Development' },
    ],
    tags: [
      { name: 'InternalNotifications', description: 'Operacoes internas de notificacao' },
    ],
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
    service: 'notification-service',
    timestamp: new Date().toISOString(),
    redis: redisStatus,
  };
});

app.register(notificationRoutes, { prefix: '/internal' });
app.register(subjectDataRoutes, { prefix: '/internal' });

app.setErrorHandler((error, _request, reply) => {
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
    return reply.status(err.statusCode).send({ message: err.message || 'Request Error' });
  }

  if (env.NODE_ENV !== 'production') {
    app.log.error(error);
  }

  return reply.status(500).send({ message: 'Internal Server Error' });
});
