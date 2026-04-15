import { FastifyInstance } from 'fastify';
import { AnalyticsController } from './analytics.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { analyticsQuerySchema } from './analytics.schema';

/**
 * Registra rotas para BI e Analytics.
 * Todas as rotas requerem o Token JWT do usuário.
 */
export async function analyticsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // Configura interceptação via Owner-Only access
  typedApp.addHook('onRequest', verifyJWT);

  // Endpoint: Análise Gastos Fixos vs. Variáveis (Regra 50-30-20)
  typedApp.get('/financial-rule', {
    schema: {
      querystring: analyticsQuerySchema
    }
  }, AnalyticsController.getFinancialRule);

  // Endpoint: Relatório de Recorrências e Assinaturas (SaaS Hunter)
  typedApp.get('/subscriptions', AnalyticsController.getSubscriptions);

  // Endpoint: Comparativo Orçado vs. Realizado (Variance Analysis)
  typedApp.get('/budget-variance', {
    schema: {
      querystring: analyticsQuerySchema
    }
  }, AnalyticsController.getBudgetVariance);

  // Endpoint: Insights de IA (Listar e Gerar)
  typedApp.get('/ai-insights', AnalyticsController.getInsights);
  typedApp.post('/ai-insights/generate', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 hour'
      }
    }
  }, AnalyticsController.generateInsights);
}

