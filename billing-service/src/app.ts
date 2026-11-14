// A augmentation de tipos do Fastify precisa ser carregada por referencia:
// um `import` do .d.ts seria removido pelo compilador por nao ter valor.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./types/fastify.d.ts" />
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
import { isUserRevoked } from './lib/token-revocation';
import { logContextPlugin } from './middlewares/log-context';
import { requestLoggerPlugin } from './middlewares/request-logger';
import { billingRoutes } from './modules/billing/billing.routes';
import { internalAdminRoutes } from './modules/internal-admin/internal-admin.routes';
import { internalSubscriptionsRoutes } from './modules/internal/internal-subscriptions.routes';
import { internalUserDataRoutes } from './modules/user-data/user-data.routes';
import { paymentsRoutes } from './modules/payments/payments.routes';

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

// Achado 7 (pentest 2026-09-26): passa a lista direto para @fastify/cors, sem
// reimplementar o wildcard manualmente com `origin: true` (que ecoa qualquer
// Origin recebido). @fastify/cors ja trata "*" dentro do array como global;
// `src/config/env.ts` recusa o boot se CORS_ORIGIN incluir "*" em producao,
// forcando uma allowlist explicita ali. /webhooks/payments nao e afetado: e
// uma chamada server-to-server do gateway de pagamento, sem header Origin, e
// o CORS so se aplica a requisicoes de navegador.
const corsOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);

app.decorate('authenticate', async (request: any, reply: any) => {
  try {
    await request.jwtVerify();
    const decoded = request.user as any;
    const sub = decoded.sub || decoded.id;

    // Achado 7 do pentest 2026-09-26 (extensão, fase 4c): rejeita access tokens
    // de contas soft-deletadas (mesma marca `revoked_user:{userId}` checada em
    // core-finance-service, wealth-service e ai-service).
    if (await isUserRevoked(sub)) {
      reply.status(401).send({ message: 'Unauthorized' });
      return;
    }

    request.user = {
      sub,
      email: decoded.email,
      planType: decoded.planType,
    };
  } catch {
    reply.status(401).send({ message: 'Unauthorized' });
  }
});

app.register(cors, {
  origin: corsOrigins,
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
      title: 'FinWise Billing Service',
      description: 'Serviço de billing: planos, assinaturas, família, promoções e cupons.',
      version: '1.0.0',
    },
    servers: [
      { url: 'http://localhost:3003', description: 'Local Development' },
    ],
    tags: [
      { name: 'Billing', description: 'Operações de planos e assinaturas' },
      { name: 'Internal', description: 'Endpoints service-to-service' },
      { name: 'InternalAdmin', description: 'Operações administrativas internas (service-to-service)' },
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
    service: 'billing-service',
    timestamp: new Date().toISOString(),
    redis: redisStatus,
  };
});

app.register(billingRoutes);
app.register(paymentsRoutes);
app.register(internalSubscriptionsRoutes, { prefix: '/internal/subscriptions' });
app.register(internalUserDataRoutes, { prefix: '/internal/users' });
app.register(internalAdminRoutes, { prefix: '/internal/admin' });

app.setErrorHandler((error, _request, reply) => {
  const err = error as any;

  if (err.validation) {
    return reply.status(400).send({ message: 'Validation Error', errors: err.validation });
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
