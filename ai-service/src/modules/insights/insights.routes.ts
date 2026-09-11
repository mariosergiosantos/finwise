import type { FastifyInstance } from 'fastify';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { generateInsightHandler, getInsightsHandler } from './insights.controller';

export async function insightsRoutes(app: FastifyInstance) {
  app.post('/insights', {
    preHandler: [verifyServiceToken],
    schema: {
      tags: ['Internal - Insights'],
      summary: 'Gera um insight financeiro com IA',
      description: 'Endpoint service-to-service. Verifica consentimento antes de processar.',
      security: [{ serviceToken: [] }],
    },
    handler: generateInsightHandler,
  });

  app.get('/insights', {
    preHandler: [verifyServiceToken],
    schema: {
      tags: ['Internal - Insights'],
      summary: 'Lista insights recentes de um usuário',
      security: [{ serviceToken: [] }],
    },
    handler: getInsightsHandler,
  });
}
