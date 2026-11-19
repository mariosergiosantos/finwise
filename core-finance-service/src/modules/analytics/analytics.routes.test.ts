jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: { findMany: jest.fn().mockResolvedValue([]) },
    budget: { findMany: jest.fn().mockResolvedValue([]) },
    userIncomePlan: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn().mockResolvedValue({}) },
  },
}));

// Sem Redis no teste unitario cada consulta de revogacao esperava as tentativas do ioredis, e as
// requisicoes ficavam ~0,8s mais lentas uma apos a outra ate estourar o timeout do Jest.
jest.mock('../../lib/token-revocation', () => ({
  isUserRevoked: jest.fn().mockResolvedValue(false),
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
}));

import { app } from '../../app';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { prisma } from '../../lib/prisma';

const userId = 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1';

function authHeaders() {
  const token = app.jwt.sign({ id: userId });
  return { authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe('analytics routes — feature gate', () => {

  afterEach(() => {
    jest.clearAllMocks();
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
    '/analytics/income-plan',
  ])('%s continua exigindo a feature paga (Analises Avancadas)', async (url) => {
    (billingFeatureGateClient.hasFeatureAccess as jest.Mock).mockResolvedValue(false);

    const response = await app.inject({ method: 'GET', url, headers: authHeaders() });

    expect(response.statusCode).toBe(402);
    expect(billingFeatureGateClient.hasFeatureAccess).toHaveBeenCalledWith(userId, 'advanced_analytics');
  });
});

describe('analytics routes — plano de divisão da renda', () => {

  beforeEach(() => {
    (billingFeatureGateClient.hasFeatureAccess as jest.Mock).mockResolvedValue(true);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });


  it('GET devolve o padrão 50-30-20 quando o usuário ainda não escolheu', async () => {
    const response = await app.inject({ method: 'GET', url: '/analytics/income-plan', headers: authHeaders() });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ essentialPct: 50, lifestylePct: 30, futurePct: 20, preset: '50-30-20', isCustomized: false });
  });

  it('PUT salva o plano do próprio usuário', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: '/analytics/income-plan',
      headers: authHeaders(),
      payload: { essentialPct: 60, lifestylePct: 20, futurePct: 20, preset: '60-20-20' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ essentialPct: 60, lifestylePct: 20, futurePct: 20, preset: '60-20-20', isCustomized: true });
    expect(prisma.userIncomePlan.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { userId } }));
  });

  it.each([
    [{ essentialPct: 60, lifestylePct: 30, futurePct: 20 }, 'soma diferente de 100'],
    [{ essentialPct: 50.5, lifestylePct: 29.5, futurePct: 20 }, 'percentual fracionado'],
    [{ essentialPct: 110, lifestylePct: -10, futurePct: 0 }, 'fora de 0 a 100'],
    [{ essentialPct: 50, lifestylePct: 30, futurePct: 20, preset: '40-40-20' }, 'modelo desconhecido'],
  ])('PUT recusa %j (%s) com 400', async (payload: Record<string, unknown>, _reason: string) => {
    const response = await app.inject({ method: 'PUT', url: '/analytics/income-plan', headers: authHeaders(), payload });

    expect(response.statusCode).toBe(400);
    expect(prisma.userIncomePlan.upsert).not.toHaveBeenCalled();
  });
});
