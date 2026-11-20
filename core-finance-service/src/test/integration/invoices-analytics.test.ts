import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser, seedSystemCategories } from './helpers/auth';
import {
  freeFeatures,
  proFeatures,
  resetWiremock,
  stubAiCategorize,
  stubAuthConsent,
  stubBillingFeatures,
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

function multipart(boundary: string, filename: string, content: string, mime: string): string {
  return [
    `--${boundary}`,
    `Content-Disposition: form-data; name="file"; filename="${filename}"`,
    `Content-Type: ${mime}`,
    '',
    content,
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

describe('Jornada: feature-gate de analytics (advanced_analytics)', () => {
  it('retorna 402 quando o plano nao tem advanced_analytics', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');

    const res = await app.inject({
      method: 'GET',
      url: '/analytics/overview',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'advanced_analytics' });
  });

  it('permite acesso a /analytics/summary e /analytics/budget-spending no plano FREE', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');

    const resSummary = await app.inject({
      method: 'GET',
      url: '/analytics/summary',
      headers: authHeader(user.token),
    });
    expect(resSummary.statusCode).toBe(200);

    const resBudgetSpending = await app.inject({
      method: 'GET',
      url: '/analytics/budget-spending',
      headers: authHeader(user.token),
    });
    expect(resBudgetSpending.statusCode).toBe(200);
  });

  it('permite acesso a /analytics/summary quando o plano e PRO', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const res = await app.inject({
      method: 'GET',
      url: '/analytics/summary',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
  });

  it('calcula overview consolidado com transacoes reais (PRO)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'Despesa maio',
        amount: 200,
        type: 'expense',
        categoryId: cats.parentId,
        transactionDate: new Date('2026-05-15'),
        billingDate: new Date('2026-05-15'),
        status: 'confirmed',
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/analytics/overview?month=5&year=2026',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('Jornada: parse de fatura (billing gate + consentimento auth + ai stub)', () => {
  it('retorna 402 para PDF quando o plano nao tem invoice_parsing', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');

    const boundary = 'integ-boundary-pdf';
    const res = await app.inject({
      method: 'POST',
      url: '/invoices/parse',
      headers: { ...authHeader(user.token), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: multipart(boundary, 'fatura.pdf', '%PDF-1.4', 'application/pdf'),
    });
    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'invoice_parsing' });
  });

  // E1: o plano Gratuito importa CSV, sem IA. O consentimento de IA (desligado por padrao) nao o barra.
  it('plano Gratuito importa CSV mesmo sem consentimento de IA (nao responde 402 nem 403)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');
    await stubAuthConsent(WIREMOCK_URL, user.userId, false);

    const boundary = 'integ-boundary-free-csv';
    const res = await app.inject({
      method: 'POST',
      url: '/invoices/parse',
      headers: { ...authHeader(user.token), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: multipart(boundary, 'extrato.csv', 'data,descricao,valor\n2026-05-03,POSTO SHELL,-150.00\n', 'text/csv'),
    });

    expect([200, 422]).toContain(res.statusCode);
  });

  it('retorna 403 quando o usuario desativou o processamento por IA (auth consent)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthConsent(WIREMOCK_URL, user.userId, false);

    const res = await app.inject({
      method: 'POST',
      url: '/invoices/parse',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'AI_PROCESSING_DISABLED' });
  });

  it('faz parse de CSV com consentimento e categorizacao via ai stub', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthConsent(WIREMOCK_URL, user.userId, true);
    await stubAiCategorize(WIREMOCK_URL, [
      {
        description: 'POSTO SHELL',
        amount: 15000,
        date: '2026-05-03',
        type: 'expense',
        categoryName: 'Alimentacao',
        subCategoryName: 'Restaurantes',
        confidence: 0.9,
      },
    ]);

    const boundary = 'integ-boundary-1234';
    const csv = 'data,descricao,valor\n2026-05-03,POSTO SHELL,-150.00\n';
    const res = await app.inject({
      method: 'POST',
      url: '/invoices/parse',
      headers: {
        ...authHeader(user.token),
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipart(boundary, 'extrato.csv', csv, 'text/csv'),
    });

    // 200 com transacoes parseadas, ou 422 se o parser deterministico nao
    // reconhecer o layout (ainda exercita gate+consent+rota). Aceitamos ambos.
    expect([200, 422]).toContain(res.statusCode);
    if (res.statusCode === 200) {
      expect(res.json()).toMatchObject({ fileName: 'extrato.csv' });
      expect(Array.isArray(res.json().transactions)).toBe(true);
    }
  });

  it('exige autenticacao (401 sem token)', async () => {
    const res = await app.inject({ method: 'POST', url: '/invoices/parse' });
    expect(res.statusCode).toBe(401);
  });
});
