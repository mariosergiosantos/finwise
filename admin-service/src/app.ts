import fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  serializerCompiler,
  validatorCompiler,
  jsonSchemaTransform,
  ZodTypeProvider,
} from 'fastify-type-provider-zod';

import { env } from './config/env';
import { setLogger } from './lib/logger-instance';
import { logContextPlugin } from './middlewares/log-context';
import { requestLoggerPlugin } from './middlewares/request-logger';
import { adminAuthRoutes } from './modules/admin-auth/admin-auth.routes';
import { plansRoutes } from './modules/plans/plans.routes';
import { featuresRoutes } from './modules/features/features.routes';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes';
import { promotionsRoutes } from './modules/promotions/promotions.routes';
import { adminUsersRoutes } from './modules/admin-users/admin-users.routes';
import { adminsRoutes } from './modules/admins/admins.routes';
import { defaultCategoriesRoutes } from './modules/default-categories/default-categories.routes';
import { redis } from './lib/redis';

export const app = fastify({
  // Atrás do gateway nginx o socket é sempre o IP do gateway. Confiar só no salto
  // 0 (o próprio gateway) faz o req.ip, e com ele o rate limit por IP, usar o
  // último elemento do X-Forwarded-For, que o gateway anexa: o cliente não
  // consegue forjá-lo. (Equivale a `trustProxy: 1`, que a tipagem não aceita.)
  trustProxy: (_address: string, hop: number) => hop === 0,
  // pino-pretty e devDependency: usar apenas em desenvolvimento.
  // Em producao usa o logger JSON padrao; em teste o logger fica desligado.
  logger:
    env.NODE_ENV === 'development'
      ? { transport: { target: 'pino-pretty', options: { colorize: true } } }
      : env.NODE_ENV === 'test'
        ? false
        : true,
}).withTypeProvider<ZodTypeProvider>();

app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);

setLogger(app.log as any);
app.register(logContextPlugin);
app.register(requestLoggerPlugin);

// Permite bodies vazios em application/json
app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
  if (!body || body === '') return done(null, {});
  try {
    done(null, JSON.parse(body as string));
  } catch (err: unknown) {
    const e = err as Error & { statusCode?: number };
    e.statusCode = 400;
    done(e);
  }
});

// ─── Plugins de segurança ──────────────────────────────────────────────────────
app.register(helmet);
app.register(cookie);

/**
 * ADMIN_JWT_SECRET — completamente separado do JWT_SECRET do portal de usuários.
 * Um token de usuário final NÃO é aceito neste serviço.
 */
// @fastify/jwt e CommonJS; o require preserva o formato que o register espera.
// eslint-disable-next-line @typescript-eslint/no-require-imports
app.register(require('@fastify/jwt'), {
  secret: env.ADMIN_JWT_SECRET,
  sign: { expiresIn: '8h' },
});

const allowedOrigins = env.ADMIN_PORTAL_ORIGINS
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.register(cors, {
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) {
      cb(null, true);
    } else {
      cb(new Error('Not allowed by CORS'), false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
});

app.register(rateLimit, {
  global: false,
  // Achado 13 (pentest 2026-09-26), Ruling P11: o bypass so depende deste flag
  // explicito, nunca de NODE_ENV diretamente (ver src/config/env.ts) — mesmo
  // mecanismo dos outros 6 servicos.
  allowList: env.RATE_LIMIT_DISABLED ? () => true : undefined,
  errorResponseBuilder: (_, context) => ({
    statusCode: 429,
    error: 'Too Many Requests',
    message: `Muitas requisições. Tente novamente em: ${context.after}`,
  }),
});

// ─── OpenAPI / Swagger ──────────────────────────────────────────────────────────
app.register(swagger, {
  openapi: {
    openapi: '3.0.3',
    info: {
      title: 'FinWise Hub — Admin API',
      description: 'Painel Administrativo: gestão de planos, promoções, cupons e suporte',
      version: '1.0.0',
    },
    servers: [
      { url: `http://localhost:${env.PORT}`, description: 'Local (admin-service)' },
    ],
    tags: [
      { name: 'Auth', description: 'Autenticação de administradores' },
      { name: 'Planos', description: 'CRUD de planos e features' },
      { name: 'Promoções', description: 'Gestão de promoções' },
      { name: 'Cupons', description: 'Gestão de cupons' },
      { name: 'Usuários', description: 'Suporte e override de assinaturas' },
      { name: 'Administradores', description: 'Gestão de contas de administrador' },
      { name: 'Categorias Padrão', description: 'Gestão de categorias padrão do sistema' },
      { name: 'Auditoria', description: 'Log de ações administrativas' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'JWT de admin (ADMIN_JWT_SECRET — diferente do token de usuário)',
        },
      },
    },
  },
  transform: jsonSchemaTransform,
});

app.register(swaggerUi, {
  routePrefix: '/docs',
  uiConfig: { docExpansion: 'list', deepLinking: true, persistAuthorization: true },
});

// ─── Health check ─────────────────────────────────────────────────────────────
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
    service: 'admin-service',
    timestamp: new Date().toISOString(),
    redis: redisStatus,
  };
});

// ─── Rotas ─────────────────────────────────────────────────────────────────────
app.register(adminAuthRoutes, { prefix: '/admin/auth' });
app.register(plansRoutes, { prefix: '/admin/plans' });
app.register(featuresRoutes, { prefix: '/admin/features' });
app.register(dashboardRoutes, { prefix: '/admin/dashboard' });
app.register(promotionsRoutes, { prefix: '/admin' });   // /admin/promotions e /admin/coupons
app.register(adminUsersRoutes, { prefix: '/admin' });   // /admin/users e /admin/audit-log
app.register(adminsRoutes, { prefix: '/admin/admins' });
app.register(defaultCategoriesRoutes, { prefix: '/admin/default-categories' });

// ─── Error handler ─────────────────────────────────────────────────────────────
app.setErrorHandler((error, _, reply) => {
  const err = error as Error & { validation?: unknown; statusCode?: number };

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
