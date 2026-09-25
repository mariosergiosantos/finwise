import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeProUser, makeUser } from './helpers/auth';
import {
  countBillingFeatureRequests,
  freeFeatures,
  proFeatures,
  resetWiremock,
  stubBillingFeatures,
  stubBillingFeaturesFailure,
} from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

const ROUTES = [
  {
    name: 'investimentos',
    url: '/investments',
    payload: { name: 'CDB Gate', amount: 100 },
    count: () => prisma.investment.count(),
  },
  {
    name: 'financiamentos',
    url: '/financings',
    payload: {
      name: 'Carro Gate',
      type: 'vehicle',
      total_amount: 30000,
      monthly_payment: 1000,
      installments_total: 30,
      start_date: '2026-01-10',
    },
    count: () => prisma.financing.count(),
  },
  {
    name: 'instituicoes',
    url: '/institutions',
    payload: { name: 'Banco Gate', sigla: 'BG', color: '#0055AA' },
    count: () => prisma.institution.count(),
  },
];

describe.each(ROUTES)('Jornada: gate de patrimonio em $name (bug 6)', ({ url, payload, count }) => {
  it('FREE recebe 402 com a feature wealth_management e nada e gravado', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');

    const listed = await app.inject({ method: 'GET', url, headers: authHeader(user.token) });
    const created = await app.inject({ method: 'POST', url, headers: authHeader(user.token), payload });

    expect(listed.statusCode).toBe(402);
    expect(listed.json()).toMatchObject({
      message: 'Esta funcionalidade requer um plano superior.',
      featureKey: 'wealth_management',
    });
    expect(created.statusCode).toBe(402);
    expect(await count()).toBe(0);
  });

  it('PRO cria (201) e lista (200)', async () => {
    const user = await makeProUser(app);

    const created = await app.inject({ method: 'POST', url, headers: authHeader(user.token), payload });
    const listed = await app.inject({ method: 'GET', url, headers: authHeader(user.token) });

    expect(created.statusCode).toBe(201);
    expect(listed.statusCode).toBe(200);
  });

  it('billing fora do ar responde 503, sem liberar nem pedir upgrade', async () => {
    const user = makeUser(app);
    await stubBillingFeaturesFailure(WIREMOCK_URL, user.userId, 500);

    const res = await app.inject({ method: 'GET', url, headers: authHeader(user.token) });

    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      message: 'Não foi possível verificar o seu plano agora. Tente novamente em instantes.',
    });
  });
});

describe('Jornada: gate sem cache', () => {
  it('consulta o billing a cada requisicao, entao o upgrade vale na hora', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');
    const before = await app.inject({ method: 'GET', url: '/investments', headers: authHeader(user.token) });

    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures(), 'PRO');
    const after = await app.inject({ method: 'GET', url: '/investments', headers: authHeader(user.token) });

    expect(before.statusCode).toBe(402);
    expect(after.statusCode).toBe(200);
    expect(await countBillingFeatureRequests(WIREMOCK_URL, user.userId)).toBe(2);
  });
});
