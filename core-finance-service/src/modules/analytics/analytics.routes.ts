import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { scopeQuerySchema } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { checkFeature } from '../../middlewares/check-feature';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { AnalyticsController } from './analytics.controller';
import { analyticsQuerySchema, summaryQuerySchema } from './analytics.schema';
import { CashForecastController } from '../cash-forecast/cash-forecast.controller';
import { cashForecastQuerySchema, forecastItemKeySchema } from '../cash-forecast/cash-forecast.schema';
import { NetWorthController } from '../net-worth/net-worth.controller';
import { netWorthHistoryQuerySchema } from '../net-worth/net-worth.schema';
import { updateIncomePlanSchema } from '../income-plan/income-plan.schema';

export async function analyticsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  // Dado real de orcamento e fluxo de caixa: "Orcamentos ativos" e feature do plano Gratuito
  // (nao de Analises Avancadas), e o card de "Fluxo de Caixa" aparece no Dashboard pra
  // qualquer usuario. Ficam FORA do gate abaixo — se entrassem no mesmo contexto que
  // /overview e as demais, herdariam o checkFeature e quebrariam silenciosamente pra quem
  // esta no plano gratuito (a UI trata 402 como "sem dados", nao mostra aviso de upgrade).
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
      description: 'Retorna receitas e despesas dos 6 meses que terminam no mes escolhido (padrao: o atual; aceita month e year).',
      security: [{ bearerAuth: [] }],
      querystring: summaryQuerySchema,
    },
  }, AnalyticsController.getSummary);

  // Investimentos e financiamentos sao do plano pago, e o historico soma os dois.
  typedApp.register(async (wealthApp) => {
    const typedWealthApp = wealthApp.withTypeProvider<ZodTypeProvider>();
    typedWealthApp.addHook('preHandler', checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT));

    typedWealthApp.get('/net-worth/history', {
      schema: {
        tags: ['Analytics'],
        summary: 'Evolucao do patrimonio',
        description: 'Um ponto por mes ate o atual. `total` nulo = nao ha registro de investimentos ou financiamentos naquele mes.',
        security: [{ bearerAuth: [] }],
        querystring: netWorthHistoryQuerySchema,
      },
    }, NetWorthController.getHistory);
  });

  // Tela de Analise: essas sim sao a feature paga (Analises Avancadas).
  typedApp.register(async (advancedApp) => {
    const typedAdvancedApp = advancedApp.withTypeProvider<ZodTypeProvider>();
    typedAdvancedApp.addHook('preHandler', checkFeature(FEATURE_KEYS.ADVANCED_ANALYTICS));

    typedAdvancedApp.get('/cash-forecast', {
      schema: {
        tags: ['Analytics'],
        summary: 'Previsao de caixa',
        description: 'Saldo dia a dia: so com os compromissos conhecidos (`certain`) e tambem com o gasto medio (`realistic`).',
        security: [{ bearerAuth: [] }],
        querystring: cashForecastQuerySchema,
      },
    }, CashForecastController.get);

    typedAdvancedApp.post('/cash-forecast/ignored', {
      schema: {
        tags: ['Analytics'],
        summary: 'Tira um item da previsao',
        security: [{ bearerAuth: [] }],
        body: forecastItemKeySchema,
      },
    }, CashForecastController.ignore);

    typedAdvancedApp.delete('/cash-forecast/ignored', {
      schema: {
        tags: ['Analytics'],
        summary: 'Volta a contar um item ignorado',
        security: [{ bearerAuth: [] }],
        querystring: forecastItemKeySchema,
      },
    }, CashForecastController.restore);

    typedAdvancedApp.get('/financial-rule', {
      schema: {
        tags: ['Analytics'],
        summary: 'Regra 50-30-20',
        description: 'Analisa distribuicao de gastos fixos, variaveis e investimentos.',
        security: [{ bearerAuth: [] }],
        querystring: analyticsQuerySchema,
      },
    }, AnalyticsController.getFinancialRule);

    typedAdvancedApp.get('/subscriptions', {
      schema: {
        tags: ['Analytics'],
        summary: 'SaaS Hunter',
        description: 'Detecta assinaturas e cobrancas recorrentes nos ultimos 90 dias.',
        security: [{ bearerAuth: [] }],
        querystring: scopeQuerySchema,
      },
    }, AnalyticsController.getSubscriptions);

    typedAdvancedApp.get('/budget-variance', {
      schema: {
        tags: ['Analytics'],
        summary: 'Orcado vs. Realizado',
        description: 'Compara orcamento planejado com gastos reais por categoria.',
        security: [{ bearerAuth: [] }],
        querystring: analyticsQuerySchema,
      },
    }, AnalyticsController.getBudgetVariance);

    typedAdvancedApp.get('/overview', {
      schema: {
        tags: ['Analytics'],
        summary: 'Overview Consolidado',
        description: 'Retorna todos os dados da tela de analise em uma unica chamada.',
        security: [{ bearerAuth: [] }],
        querystring: analyticsQuerySchema,
      },
    }, AnalyticsController.getOverview);

    // Plano de divisao da renda (Essencial / Estilo de vida / Futuro) usado pela tela de Analise.
    typedAdvancedApp.get('/income-plan', {
      schema: {
        tags: ['Analytics'],
        summary: 'Plano de divisao da renda',
        description: 'Percentuais escolhidos pelo usuario; sem escolha, devolve o padrao 50-30-20.',
        security: [{ bearerAuth: [] }],
      },
    }, AnalyticsController.getIncomePlan);

    typedAdvancedApp.put('/income-plan', {
      schema: {
        tags: ['Analytics'],
        summary: 'Salvar plano de divisao da renda',
        description: 'Os tres percentuais sao inteiros de 0 a 100 e precisam somar 100.',
        security: [{ bearerAuth: [] }],
        body: updateIncomePlanSchema,
      },
    }, AnalyticsController.updateIncomePlan);
  });
}
