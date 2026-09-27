import type { FastifyInstance } from 'fastify';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { generateFinancialInsightsHandler, getFinancialInsightsHandler } from './financial-insight.controller';

// Unico chamador real (grep de `signInternalToken('ai-service')` em
// core-finance-service/src/lib/ai-service.client.ts).
const FINANCIAL_INSIGHTS_READERS = ['core-finance-service'];

export async function financialInsightsRoutes(app: FastifyInstance) {
  app.post('/financial-insights', {
    preHandler: [verifyServiceToken, requireInternalIssuer(FINANCIAL_INSIGHTS_READERS)],
    schema: {
      tags: ['Internal - Financial Insights'],
      summary: 'Gera insights financeiros personalizados com IA',
      security: [{ serviceToken: [] }],
    },
    handler: generateFinancialInsightsHandler,
  });

  app.get('/financial-insights', {
    preHandler: [verifyServiceToken, requireInternalIssuer(FINANCIAL_INSIGHTS_READERS)],
    schema: {
      tags: ['Internal - Financial Insights'],
      summary: 'Lista insights financeiros recentes de um usuário',
      security: [{ serviceToken: [] }],
    },
    handler: getFinancialInsightsHandler,
  });
}
