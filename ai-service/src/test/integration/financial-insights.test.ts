import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { internalServiceHeader, bearerHeader, TEST_USER_ID } from './helpers/auth';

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
