import type { FastifyInstance } from 'fastify';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { generateFinancialInsightsHandler, getFinancialInsightsHandler } from './financial-insight.controller';

export async function financialInsightsRoutes(app: FastifyInstance) {
  app.post('/financial-insights', {
    preHandler: [verifyServiceToken],
    schema: {
      tags: ['Internal - Financial Insights'],
      summary: 'Gera insights financeiros personalizados com IA',
      security: [{ serviceToken: [] }],
    },
    handler: generateFinancialInsightsHandler,
  });

  app.get('/financial-insights', {
    preHandler: [verifyServiceToken],
    schema: {
      tags: ['Internal - Financial Insights'],
      summary: 'Lista insights financeiros recentes de um usuário',
      security: [{ serviceToken: [] }],
    },
    handler: getFinancialInsightsHandler,
  });
}
