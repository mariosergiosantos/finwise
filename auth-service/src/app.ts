import cookie from '@fastify/cookie';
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
import { pinoConfig } from './config/logger';
import { setLogger } from './lib/logger-instance';
import { logContextPlugin } from './middlewares/log-context';
import { requestLoggerPlugin } from './middlewares/request-logger';
import { prisma } from './lib/prisma';
import { redis } from './lib/redis';
import { ACCESS_TOKEN_TTL_SECONDS } from './lib/token-revocation';
import { authRoutes } from './modules/auth/auth.routes';
import { internalUsersRoutes } from './modules/internal/internal-users.routes';
import { notificationPreferencesRoutes } from './modules/notification-preferences/notification-preferences.routes';
import { onboardingRoutes } from './modules/onboarding/onboarding.routes';
import { privacyRoutes } from './modules/privacy/privacy.routes';

export const app = fastify({
  // Atrás do gateway nginx o socket é sempre o IP do gateway. Confiar só no salto
  // 0 (o próprio gateway) faz o req.ip, e com ele o rate limit por IP, usar o
  // último elemento do X-Forwarded-For, que o gateway anexa: o cliente não
  // consegue forjá-lo. (Equivale a `trustProxy: 1`, que a tipagem não aceita.)
  trustProxy: (_address: string, hop: number) => hop === 0,
  logger: pinoConfig,
}).withTypeProvider<ZodTypeProvider>();

app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);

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

// Contexto de logging (correlationId + userId) e log de requisições.
// Registrados cedo para que o hook onRoute envolva todas as rotas seguintes.
app.register(logContextPlugin);
app.register(requestLoggerPlugin);

app.register(helmet);
app.register(cookie);

app.register(jwt, {
  secret: env.JWT_SECRET,
  // Fonte unica de verdade da vida do access token: ../lib/token-revocation.ts
  // usa a mesma constante como TTL da marca de revogacao (achado 7).
  sign: { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
});

const corsOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);
const corsOrigin = corsOrigins.includes('*') ? true : corsOrigins;

app.decorate('authenticate', async (request: any, reply: any) => {
  try {
    await request.jwtVerify();
    const decoded = request.user as any;
    const userId = decoded.sub || decoded.id;

    if (!userId) {
      return reply.status(401).send({ message: 'Unauthorized' });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, deletedAt: true },
    });

    if (!user || user.deletedAt) {
      return reply.status(401).send({ message: 'Unauthorized' });
    }

    request.user = {
      sub: user.id,
      email: decoded.email,
      planType: decoded.planType,
    };
  } catch {
    return reply.status(401).send({ message: 'Unauthorized' });
  }
});

app.register(cors, {
  origin: corsOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
});

app.register(multipart, {
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
});

app.register(rateLimit, {
  global: false,
  // Achado 13 (pentest 2026-09-26): o bypass so depende deste flag explicito, nunca
  // de NODE_ENV diretamente (ver src/config/env.ts).
  allowList: env.RATE_LIMIT_DISABLED ? () => true : undefined,
  errorResponseBuilder: function (_request, context) {
    return {
      statusCode: 429,
      error: 'Too Many Requests',
      message: `Muitas requisicoes. Tente novamente em: ${context.after}`,
    };
  },
});

app.register(swagger, {
  openapi: {
    openapi: '3.0.3',
    info: {
      title: 'FinWise Auth Service',
      description: 'Servico de identidade, autenticacao e LGPD do FinWise',
      version: '1.0.0',
    },
    servers: [
      { url: 'http://localhost:3001', description: 'Local Development' },
    ],
    tags: [
      { name: 'Auth', description: 'Autenticacao e perfil do usuario' },
      { name: 'Privacy', description: 'Consentimentos, exportacao e exclusao de conta' },
      { name: 'Internal', description: 'Endpoints service-to-service' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Token JWT obtido via POST /auth/login',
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

  return { status: 'ok', timestamp: new Date().toISOString(), redis: redisStatus };
});

app.register(authRoutes, { prefix: '/auth' });
app.register(onboardingRoutes, { prefix: '/auth/onboarding' });
app.register(notificationPreferencesRoutes, { prefix: '/auth' });
app.register(privacyRoutes);
app.register(internalUsersRoutes, { prefix: '/internal/users' });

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
    return reply.status(err.statusCode).send({
      message: err.message || 'Request Error',
    });
  }

  if (env.NODE_ENV !== 'production') {
    app.log.error(error);
  }

  return reply.status(500).send({ message: 'Internal Server Error' });
});
