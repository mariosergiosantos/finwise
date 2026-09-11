import { FastifyInstance } from 'fastify';
import { AnalyticsController } from './analytics.controller';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { analyticsQuerySchema } from './analytics.schema';
import { checkFeature } from '../../middlewares/check-feature';
import { FEATURE_KEYS } from '../../lib/feature-keys';

/**
 * Registra rotas para BI e Analytics.
 * Todas as rotas requerem o Token JWT do usuário.
 */
export async function analyticsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // Configura interceptação via Owner-Only access
  typedApp.addHook('onRequest', verifyJWT);

  // Todos os endpoints de analytics requerem plano Pro ou Família
  typedApp.addHook('preHandler', checkFeature(FEATURE_KEYS.ADVANCED_ANALYTICS));

  // Endpoint: Análise Gastos Fixos vs. Variáveis (Regra 50-30-20)
  typedApp.get('/financial-rule', {
    schema: {
      tags: ['Analytics'],
      summary: 'Regra 50-30-20',
      description: 'Analisa distribuição de gastos fixos, variáveis e investimentos.',
      security: [{ bearerAuth: [] }],
      querystring: analyticsQuerySchema
    }
  }, AnalyticsController.getFinancialRule);

  typedApp.get('/subscriptions', {
    schema: {
      tags: ['Analytics'],
      summary: 'SaaS Hunter',
      description: 'Detecta assinaturas e cobranças recorrentes nos últimos 90 dias.',
      security: [{ bearerAuth: [] }],
    }
  }, AnalyticsController.getSubscriptions);

  typedApp.get('/budget-variance', {
    schema: {
      tags: ['Analytics'],
      summary: 'Orçado vs. Realizado',
      description: 'Compara orçamento planejado com gastos reais por categoria.',
      security: [{ bearerAuth: [] }],
      querystring: analyticsQuerySchema
    }
  }, AnalyticsController.getBudgetVariance);

  typedApp.get('/budget-spending', {
    schema: {
      tags: ['Analytics'],
      summary: 'Gastos por Orçamento',
      description: 'Retorna gastos reais agrupados por categoria no formato Record.',
      security: [{ bearerAuth: [] }],
      querystring: analyticsQuerySchema
    }
  }, AnalyticsController.getBudgetSpending);

  typedApp.get('/summary', {
    schema: {
      tags: ['Analytics'],
      summary: 'Resumo de Fluxo de Caixa',
      description: 'Retorna dados de receitas e despesas dos últimos 6 meses.',
      security: [{ bearerAuth: [] }],
    }
  }, AnalyticsController.getSummary);

  typedApp.get('/ai-insights', {
    schema: {
      tags: ['Analytics'],
      summary: 'Listar insights de IA',
      description: 'Retorna insights financeiros gerados anteriormente.',
      security: [{ bearerAuth: [] }],
    }
  }, AnalyticsController.getInsights);

  typedApp.get('/overview', {
    schema: {
      tags: ['Analytics'],
      summary: 'Overview Consolidado',
      description: 'Retorna todos os dados da tela de análise em uma única chamada: total gasto, regra 50-30-20, meta de saúde financeira, SaaS, acurácia do orçamento, gastos por categoria, top subcategorias e por instituição.',
      security: [{ bearerAuth: [] }],
      querystring: analyticsQuerySchema
    }
  }, AnalyticsController.getOverview);

  typedApp.post('/ai-insights/generate', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 hour'
      }
    },
    schema: {
      tags: ['Analytics'],
      summary: 'Gerar insights via IA',
      description: 'Gera novos insights financeiros personalizados via IA. Rate limit: 5 req/hora.',
      security: [{ bearerAuth: [] }],
    }
  }, AnalyticsController.generateInsights);
}

