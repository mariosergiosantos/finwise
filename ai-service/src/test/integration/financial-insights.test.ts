import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { internalServiceHeader, bearerHeader, TEST_USER_ID } from './helpers/auth';
import {
  aiProviderStubBaseUrl,
  stubAiInsightsResponse,
  stubBillingFailureForUser,
  stubBillingFeaturesForUser,
  stubConsentFailureForUser,
  stubConsentForUser,
} from './helpers/wiremock';

// Todos os serviços externos apontam para o mesmo WireMock (.env.integration).
const BILLING = process.env.BILLING_SERVICE_URL!;
const AI = aiProviderStubBaseUrl();
const AUTH = process.env.AUTH_SERVICE_URL!;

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
});

describe('Jornada: health', () => {
  it('GET /health responde ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', service: 'ai-service' });
  });
});

describe('Jornada: insights financeiros internos (service token, IA stubada)', () => {
  it('gera insights, persiste no banco e os lista', async () => {
    const gen = await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
      payload: { userId: TEST_USER_ID, context: { summary: { totalIncome: 5000 } } },
    });
    expect(gen.statusCode).toBe(200);
    expect(gen.json().insights.length).toBeGreaterThanOrEqual(1);

    const dbCount = await prisma.financialInsight.count({ where: { userId: TEST_USER_ID } });
    expect(dbCount).toBeGreaterThanOrEqual(1);

    const list = await app.inject({
      method: 'GET',
      url: `/internal/financial-insights?userId=${TEST_USER_ID}`,
      headers: internalServiceHeader(),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().insights.length).toBeGreaterThanOrEqual(1);
  });

  it('rejeita sem service token (401)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      payload: { userId: TEST_USER_ID, context: {} },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: insights públicos do usuário (JWT)', () => {
  it('gera insights via JWT (busca contexto no core-finance stubado)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ai-insights/generate',
      headers: bearerHeader(app),
    });
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.json())).toBe(true);
    expect(res.json().length).toBeGreaterThanOrEqual(1);
  });

  it('lista insights do usuário autenticado via JWT', async () => {
    await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app) });

    const list = await app.inject({ method: 'GET', url: '/ai-insights/', headers: bearerHeader(app) });
    expect(list.statusCode).toBe(200);
    expect(Array.isArray(list.json())).toBe(true);
    expect(list.json().length).toBeGreaterThanOrEqual(1);
  });

  it('bloqueia listagem pública sem JWT (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/ai-insights/' });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: gate de plano dos insights pelo billing (bug 7)', () => {
  it('responde 402 quando o billing não libera ai_categorization', async () => {
    const userId = randomUUID();
    await stubBillingFeaturesForUser(BILLING, userId, []);

    const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

    expect(res.statusCode).toBe(402);
    expect(await prisma.financialInsight.count({ where: { userId } })).toBe(0);
  });

  it('gera insights quando o billing libera ai_categorization (o JWT não carrega planType)', async () => {
    const userId = randomUUID();
    await stubBillingFeaturesForUser(BILLING, userId, ['ai_categorization']);

    const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

    expect(res.statusCode).toBe(200);
    expect(await prisma.financialInsight.count({ where: { userId } })).toBeGreaterThanOrEqual(1);
  });

  it('responde 503 quando o billing está fora do ar', async () => {
    const userId = randomUUID();
    await stubBillingFailureForUser(BILLING, userId);

    const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

    expect(res.statusCode).toBe(503);
  });
});

describe('Jornada: resposta da IA fora do contrato (bug 11)', () => {
  it('normaliza type desconhecido para tip e responde 200', async () => {
    const marker = `bug11-normaliza-${randomUUID()}`;
    await stubAiInsightsResponse(AI, marker, [
      { title: 'Atencao', description: 'Gasto alto no mes.', savingsAmount: 0, type: 'warning' },
    ]);

    const res = await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
      payload: { userId: TEST_USER_ID, context: { marker } },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().insights).toEqual([expect.objectContaining({ title: 'Atencao', type: 'tip' })]);
  });

  it('responde 502 quando nenhum item da IA é válido, sem gravar nada', async () => {
    const marker = `bug11-invalido-${randomUUID()}`;
    await stubAiInsightsResponse(AI, marker, [{ title: '', description: '' }, { foo: 'bar' }]);

    const res = await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
      payload: { userId: TEST_USER_ID, context: { marker } },
    });

    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ message: 'A IA devolveu uma resposta inválida. Tente novamente.' });
    expect(await prisma.financialInsight.count({ where: { userId: TEST_USER_ID } })).toBe(0);
  });
});

describe('Jornada: consentimento de IA nos insights públicos (bug 9)', () => {
  it('responde 403 AI_PROCESSING_DISABLED quando o usuário não consentiu', async () => {
    const userId = randomUUID();
    await stubConsentForUser(AUTH, userId, false);

    const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'AI_PROCESSING_DISABLED' });
    expect(await prisma.financialInsight.count({ where: { userId } })).toBe(0);
  });

  it('responde 503 quando o auth-service falha', async () => {
    const userId = randomUUID();
    await stubConsentFailureForUser(AUTH, userId);

    const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

    expect(res.statusCode).toBe(503);
  });

  it('plano sem a feature responde 402 antes de olhar o consentimento', async () => {
    const userId = randomUUID();
    await stubBillingFeaturesForUser(BILLING, userId, []);
    await stubConsentForUser(AUTH, userId, false);

    const res = await app.inject({ method: 'POST', url: '/ai-insights/generate', headers: bearerHeader(app, userId) });

    expect(res.statusCode).toBe(402);
  });
});

describe('Jornada: insights internos exigem userId e consentimento (bug 9)', () => {
  it('responde 400 sem userId', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
      payload: { context: {} },
    });

    expect(res.statusCode).toBe(400);
  });

  it('responde 403 quando o usuário não consentiu', async () => {
    const userId = randomUUID();
    await stubConsentForUser(AUTH, userId, false);

    const res = await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
      payload: { userId, context: {} },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'AI_PROCESSING_DISABLED' });
    expect(await prisma.financialInsight.count({ where: { userId } })).toBe(0);
  });
});

describe('Jornada: GET /internal/financial-insights exige userId válido (bug 15)', () => {
  it('responde 400 sem userId, sem vazar insights de outros usuários', async () => {
    const userA = randomUUID();
    const userB = randomUUID();

    await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
      payload: { userId: userA, context: { marker: `bug15-a-${userA}` } },
    });
    await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
      payload: { userId: userB, context: { marker: `bug15-b-${userB}` } },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
    });

    expect(res.statusCode).toBe(400);
  });

  it('com userId de A, devolve só os insights de A, nunca os de B', async () => {
    const userA = randomUUID();
    const userB = randomUUID();

    await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
      payload: { userId: userA, context: { marker: `bug15-a-${userA}` } },
    });
    await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      headers: internalServiceHeader(),
      payload: { userId: userB, context: { marker: `bug15-b-${userB}` } },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/internal/financial-insights?userId=${userA}`,
      headers: internalServiceHeader(),
    });

    expect(res.statusCode).toBe(200);
    const insights = res.json().insights;
    expect(insights.length).toBeGreaterThanOrEqual(1);
    expect(insights.every((i: { userId: string }) => i.userId === userA)).toBe(true);
  });
});
