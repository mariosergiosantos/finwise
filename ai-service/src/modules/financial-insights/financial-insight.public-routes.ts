import type { FastifyInstance } from 'fastify';
import { verifyJWT } from '../../middlewares/verify-jwt';
import {
  generateInsightsForUserHandler,
  listInsightsForUserHandler,
} from './financial-insight.controller';

/**
 * Public routes — authenticated by the user's JWT token.
 * These replace the former core-finance-service /analytics/ai-insights endpoints.
 * Registered under prefix /ai-insights in app.ts.
 */
export async function financialInsightsPublicRoutes(app: FastifyInstance) {
  app.addHook('onRequest', verifyJWT);

  app.get('/', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: {
      tags: ['Financial Insights'],
      summary: 'Listar insights financeiros do usuário',
      description: 'Retorna os insights financeiros gerados pela IA para o usuário autenticado.',
      security: [{ bearerAuth: [] }],
    },
    handler: listInsightsForUserHandler,
  });

  app.post('/generate', {
    config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    schema: {
      tags: ['Financial Insights'],
      summary: 'Gerar insights financeiros via IA',
      description: 'Gera novos insights financeiros personalizados. Rate limit: 5 req/hora.',
      security: [{ bearerAuth: [] }],
    },
    handler: generateInsightsForUserHandler,
  });
}
