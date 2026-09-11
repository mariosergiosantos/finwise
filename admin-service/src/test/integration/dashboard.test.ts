import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma-admin';
import {
  startIntegrationRuntime,
  resetIntegrationDatabase,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { seedAndLoginAdmin, authHeader } from './helpers/auth';
import { resetWiremock, stubJson, sampleBillingMetrics } from './helpers/wiremock';

describe('Jornada: Dashboard de métricas de negócio (via billing stub)', () => {
  let app: FastifyInstance;
  let prisma: PrismaClient;

  beforeAll(async () => {
    ({ app, prisma } = await startIntegrationRuntime());
  });

  beforeEach(async () => {
    await resetIntegrationDatabase(prisma);
    await resetWiremock(WIREMOCK_URL);
  });

  afterAll(async () => {
    await stopIntegrationRuntime();
  });

  it('SUPPORT consegue ler métricas (rota de leitura, sem restrição de role)', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });
    const metrics = sampleBillingMetrics();
    await stubJson(WIREMOCK_URL, 'GET', { urlPath: '/internal/admin/metrics' }, 200, metrics);

    const response = await app.inject({
      method: 'GET',
      url: '/admin/dashboard/metrics',
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.snapshot.mrr).toBe(4348.1);
    expect(body.snapshot.activeSubscribers).toEqual({ total: 142, pro: 120, family: 22 });
    expect(body.revenueByMonth).toHaveLength(2);
  });

  it('rejeita requisição sem token (401)', async () => {
    const response = await app.inject({ method: 'GET', url: '/admin/dashboard/metrics' });
    expect(response.statusCode).toBe(401);
  });

  it('repassa o parâmetro months da querystring para o billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });
    const metrics = sampleBillingMetrics({ revenueByMonth: [{ month: '2026-09', totalPaid: 100, invoiceCount: 3 }] });
    await stubJson(
      WIREMOCK_URL,
      'GET',
      { urlPath: '/internal/admin/metrics', queryParameters: { months: { equalTo: '3' } } },
      200,
      metrics,
    );

    const response = await app.inject({
      method: 'GET',
      url: '/admin/dashboard/metrics?months=3',
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().revenueByMonth).toHaveLength(1);
  });
});
