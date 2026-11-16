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
import { logContextPlugin } from './middlewares/log-context';
import { requestLoggerPlugin } from './middlewares/request-logger';
import { aiToolsRoutes } from './modules/ai-tools/ai-tools.routes';
import { financingRoutes } from './modules/financings/financing.routes';
import { internalOpenFinanceRoutes } from './modules/open-finance/open-finance.routes';
import { institutionRoutes } from './modules/institutions/institution.routes';
import { internalInstitutionRoutes } from './modules/institutions/institution-sync.routes';
import { investmentRoutes } from './modules/investments/investment.routes';
import { internalInvestmentRoutes } from './modules/investments/investment-internal.routes';
import { internalUserDataRoutes } from './modules/user-data/user-data.routes';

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

// Contexto de logging (correlationId + userId) e log de requisições.
// Registrados cedo para que o hook onRoute envolva todas as rotas seguintes.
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
// forcando uma allowlist explicita ali.
const corsOrigins = env.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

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
      title: 'FinWise Wealth Service',
      version: '1.0.0',
      description: 'Serviço de patrimônio: investimentos, financiamentos e instituições.',
    },
    servers: [{ url: 'http://localhost:3005', description: 'Local Development' }],
    tags: [
      { name: 'Investments', description: 'Gestão de investimentos' },
      { name: 'Financings', description: 'Gestão de financiamentos' },
      { name: 'Institutions', description: 'Gestão de instituições financeiras' },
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

app.get('/health', async () => ({
  status: 'ok',
  service: 'wealth-service',
  timestamp: new Date().toISOString(),
}));

app.register(investmentRoutes, { prefix: '/investments' });
app.register(financingRoutes, { prefix: '/financings' });
app.register(institutionRoutes, { prefix: '/institutions' });
app.register(internalOpenFinanceRoutes, { prefix: '/internal/open-finance' });
app.register(internalInstitutionRoutes, { prefix: '/internal/institutions' });
app.register(internalInvestmentRoutes, { prefix: '/internal/investments' });
app.register(internalUserDataRoutes, { prefix: '/internal/users' });
app.register(aiToolsRoutes, { prefix: '/internal/ai-tools' });

app.setErrorHandler((error, _, reply) => {
  const err = error as any;

  if (err.validation) {
    return reply.status(400).send({ message: 'Validation Error', errors: err.validation });
  }

  if (err.statusCode) {
    return reply.status(err.statusCode).send({ message: err.message || 'Request Error' });
  }

  if (env.NODE_ENV !== 'production') {
    app.log.error(error);
  }

  return reply.status(500).send({ message: 'Internal Server Error' });
});
