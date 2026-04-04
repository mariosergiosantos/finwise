import { FastifyInstance } from 'fastify';
import { AnalyticsController } from './analytics.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';

/**
 * Registra rotas para BI e Analytics.
 * Todas as rotas requerem o Token JWT do usuário.
 */
export async function analyticsRoutes(app: FastifyInstance) {
  // Configura interceptação via Owner-Only access
  app.addHook('onRequest', verifyJWT);

  // Endpoint: Análise Gastos Fixos vs. Variáveis (Regra 50-30-20)
  app.get('/financial-rule', AnalyticsController.getFinancialRule);

  // Endpoint: Relatório de Recorrências e Assinaturas (SaaS Hunter)
  app.get('/subscriptions', AnalyticsController.getSubscriptions);

  // Endpoint: Comparativo Orçado vs. Realizado (Variance Analysis)
  app.get('/budget-variance', AnalyticsController.getBudgetVariance);

  // Endpoint: Insights de IA (Listar e Gerar)
  app.get('/ai-insights', AnalyticsController.getInsights);
  app.post('/ai-insights/generate', AnalyticsController.generateInsights);
}

