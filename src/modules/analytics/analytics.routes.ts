import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { checkFeature } from '../../middlewares/check-feature';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { AnalyticsController } from './analytics.controller';
import { analyticsQuerySchema } from './analytics.schema';

export async function analyticsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);
  typedApp.addHook('preHandler', checkFeature(FEATURE_KEYS.ADVANCED_ANALYTICS));

  typedApp.get('/financial-rule', {
    schema: {
      tags: ['Analytics'],
      summary: 'Regra 50-30-20',
      description: 'Analisa distribuicao de gastos fixos, variaveis e investimentos.',
      security: [{ bearerAuth: [] }],
      querystring: analyticsQuerySchema,
    },
  }, AnalyticsController.getFinancialRule);

  typedApp.get('/subscriptions', {
    schema: {
      tags: ['Analytics'],
      summary: 'SaaS Hunter',
      description: 'Detecta assinaturas e cobrancas recorrentes nos ultimos 90 dias.',
      security: [{ bearerAuth: [] }],
    },
  }, AnalyticsController.getSubscriptions);

  typedApp.get('/budget-variance', {
    schema: {
      tags: ['Analytics'],
      summary: 'Orcado vs. Realizado',
      description: 'Compara orcamento planejado com gastos reais por categoria.',
      security: [{ bearerAuth: [] }],
      querystring: analyticsQuerySchema,
    },
  }, AnalyticsController.getBudgetVariance);

  typedApp.get('/budget-spending', {
    schema: {
      tags: ['Analytics'],
      summary: 'Gastos por Orcamento',
      description: 'Retorna gastos reais agrupados por categoria no formato Record.',
      security: [{ bearerAuth: [] }],
      querystring: analyticsQuerySchema,
    },
  }, AnalyticsController.getBudgetSpending);

  typedApp.get('/summary', {
    schema: {
      tags: ['Analytics'],
      summary: 'Resumo de Fluxo de Caixa',
      description: 'Retorna dados de receitas e despesas dos ultimos 6 meses.',
      security: [{ bearerAuth: [] }],
    },
  }, AnalyticsController.getSummary);

  typedApp.get('/ai-insights', {
    schema: {
      tags: ['Analytics'],
      summary: 'Listar insights de IA',
      description: 'Retorna insights financeiros gerados anteriormente.',
      security: [{ bearerAuth: [] }],
    },
  }, AnalyticsController.getInsights);

  typedApp.get('/overview', {
    schema: {
      tags: ['Analytics'],
      summary: 'Overview Consolidado',
      description: 'Retorna todos os dados da tela de analise em uma unica chamada.',
      security: [{ bearerAuth: [] }],
      querystring: analyticsQuerySchema,
    },
  }, AnalyticsController.getOverview);

  typedApp.post('/ai-insights/generate', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 hour',
      },
    },
    schema: {
      tags: ['Analytics'],
      summary: 'Gerar insights via IA',
      description: 'Gera novos insights financeiros personalizados via IA. Rate limit: 5 req/hora.',
      security: [{ bearerAuth: [] }],
    },
  }, AnalyticsController.generateInsights);
}
