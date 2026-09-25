import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { internalServiceHeader, sampleCategories, TEST_USER_ID } from './helpers/auth';
import { stubConsentForUser } from './helpers/wiremock';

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

describe('Jornada: categorização (service-to-service, IA stubada)', () => {
  it('categoriza transações via IA e popula o cache', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      headers: internalServiceHeader(),
      payload: {
        userId: TEST_USER_ID,
        transactions: [{ description: 'RESTAURANTE BOM', amount: -5000, type: 'expense' }],
        categories: sampleCategories,
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.results).toHaveLength(1);
    expect(body.results[0].categoryName).toBe('Alimentação');
    expect(body).toHaveProperty('processedAt');

    // O cache é gravado de forma assíncrona (fire-and-forget) — aguarda aparecer.
    let total = 0;
    for (let i = 0; i < 15; i++) {
      const stats = await app.inject({ method: 'GET', url: '/internal/categorize/stats', headers: internalServiceHeader() });
      total = stats.json().totalCached;
      if (total >= 1) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(total).toBeGreaterThanOrEqual(1);
  });

  it('rejeita categorização sem service token (401)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      payload: { userId: TEST_USER_ID, transactions: [{ description: 'X', amount: -1 }], categories: sampleCategories },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: extração de transações de texto (IA stubada)', () => {
  it('extrai transações de texto livre', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/internal/extract',
      headers: internalServiceHeader(),
      payload: { userId: TEST_USER_ID, text: 'Extrato: PADARIA PAORAO 25,50 em 10/05' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Array.isArray(body.transactions)).toBe(true);
    expect(body.transactions[0]).toMatchObject({ description: 'PADARIA PAORAO' });
  });

  it('responde 400 sem userId', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/internal/extract',
      headers: internalServiceHeader(),
      payload: { text: 'Extrato: PADARIA PAORAO 25,50 em 10/05' },
    });

    expect(res.statusCode).toBe(400);
  });

  it('responde 403 quando o usuário não consentiu o processamento por IA (bug 9)', async () => {
    const userId = randomUUID();
    await stubConsentForUser(AUTH, userId, false);

    const res = await app.inject({
      method: 'POST',
      url: '/internal/extract',
      headers: internalServiceHeader(),
      payload: { userId, text: 'Extrato: PADARIA PAORAO 25,50 em 10/05' },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'AI_PROCESSING_DISABLED' });
  });
});
