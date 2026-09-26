import type { FastifyInstance } from 'fastify';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { generateInsightHandler, getInsightsHandler } from './insights.controller';

// Sem chamador HTTP conhecido hoje (nenhum */src/lib/*ai-service.client.ts* usa
// /internal/insights; parece superado por /internal/financial-insights). Restrito
// ao unico consumidor real deste servico (core-finance-service) como dono mais
// plausivel — ver fase-2-report.md (deviation).
const INSIGHTS_READERS = ['core-finance-service'];

export async function insightsRoutes(app: FastifyInstance) {
  app.post('/insights', {
    preHandler: [verifyServiceToken, requireInternalIssuer(INSIGHTS_READERS)],
    schema: {
      tags: ['Internal - Insights'],
      summary: 'Gera um insight financeiro com IA',
      description: 'Endpoint service-to-service. Verifica consentimento antes de processar.',
      security: [{ serviceToken: [] }],
    },
    handler: generateInsightHandler,
  });

  app.get('/insights', {
    preHandler: [verifyServiceToken, requireInternalIssuer(INSIGHTS_READERS)],
    schema: {
      tags: ['Internal - Insights'],
      summary: 'Lista insights recentes de um usuário',
      security: [{ serviceToken: [] }],
    },
    handler: getInsightsHandler,
  });
}
