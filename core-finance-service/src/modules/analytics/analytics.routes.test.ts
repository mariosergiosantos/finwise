jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: { findMany: jest.fn().mockResolvedValue([]) },
    budget: { findMany: jest.fn().mockResolvedValue([]) },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
}));

import { app } from '../../app';
import { billingFeatureGateClient } from '../../lib/billing-service.client';

const userId = 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1';

function authHeaders() {
  const token = app.jwt.sign({ id: userId });
  return { authorization: `Bearer ${token}` };
}

describe('analytics routes — feature gate', () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  // /budgets ja e um recurso do plano Gratuito ("Orcamentos ativos" aparece marcado pro
  // Free no admin-hub), mas o dado de gasto real vinha de uma rota registrada dentro do
  // mesmo modulo das analises avancadas (pagas) e herdava o gate delas sem querer: o card
  // de "Gasto" do orcamento ficava sempre em R$0,00 pra quem esta no plano gratuito. O mesmo
  // valia pro grafico de Fluxo de Caixa do Dashboard (/analytics/summary).
  it.each(['/analytics/budget-spending?month=9&year=2026', '/analytics/summary'])(
    '%s nao exige a feature paga (Analises Avancadas)',
    async (url) => {
      (billingFeatureGateClient.hasFeatureAccess as jest.Mock).mockResolvedValue(false);

      const response = await app.inject({ method: 'GET', url, headers: authHeaders() });

      expect(response.statusCode).not.toBe(402);
      expect(response.statusCode).toBe(200);
    },
  );

  // As demais rotas do modulo (a tela de Analise em si) continuam exigindo a feature paga —
  // isso e intencional, nao deve regredir com a correcao acima.
  it.each([
    '/analytics/overview?month=9&year=2026',
    '/analytics/financial-rule?month=9&year=2026',
    '/analytics/subscriptions',
    '/analytics/budget-variance?month=9&year=2026',
  ])('%s continua exigindo a feature paga (Analises Avancadas)', async (url) => {
    (billingFeatureGateClient.hasFeatureAccess as jest.Mock).mockResolvedValue(false);

    const response = await app.inject({ method: 'GET', url, headers: authHeaders() });

    expect(response.statusCode).toBe(402);
    expect(billingFeatureGateClient.hasFeatureAccess).toHaveBeenCalledWith(userId, 'advanced_analytics');
  });
});
