import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma-admin';
import {
  startIntegrationRuntime,
  resetIntegrationDatabase,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { seedAndLoginAdmin, authHeader } from './helpers/auth';
import { resetWiremock, stubJson, samplePlan } from './helpers/wiremock';

describe('Jornada: Planos (via billing stub)', () => {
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

  it('lista planos repassando a resposta do billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });
    const plan = samplePlan({ name: 'Free', type: 'FREE', price: 0 });
    await stubJson(WIREMOCK_URL, 'GET', { urlPath: '/internal/admin/plans' }, 200, [plan]);

    const response = await app.inject({
      method: 'GET',
      url: '/admin/plans',
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as Array<{ name: string }>;
    expect(body).toHaveLength(1);
    expect(body[0].name).toBe('Free');
  });

  it('SUPERADMIN cria plano repassando o body ao billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    const created = samplePlan({ name: 'Pro', type: 'PRO', price: 29.9 });
    await stubJson(WIREMOCK_URL, 'POST', { urlPath: '/internal/admin/plans' }, 201, created);

    const response = await app.inject({
      method: 'POST',
      url: '/admin/plans',
      headers: authHeader(admin.accessToken),
      payload: { name: 'Pro', type: 'PRO', price: 29.9, description: 'Plano profissional' },
    });

    expect([200, 201]).toContain(response.statusCode);
    expect(response.json().name).toBe('Pro');
  });

  it('SUPERADMIN atualiza plano (PUT) via billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    const updated = samplePlan({ name: 'Pro Plus', price: 39.9 });
    await stubJson(
      WIREMOCK_URL,
      'PUT',
      { urlPathPattern: '/internal/admin/plans/[^/]+' },
      200,
      updated,
    );

    const response = await app.inject({
      method: 'PUT',
      url: '/admin/plans/11111111-1111-4111-8111-111111111111',
      headers: authHeader(admin.accessToken),
      payload: { name: 'Pro Plus', price: 39.9 },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().name).toBe('Pro Plus');
  });

  it('SUPPORT não pode criar plano (403, sem tocar no billing)', async () => {
    const support = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });

    const response = await app.inject({
      method: 'POST',
      url: '/admin/plans',
      headers: authHeader(support.accessToken),
      payload: { name: 'Pro', type: 'PRO', price: 29.9 },
    });
    expect(response.statusCode).toBe(403);
  });

  it('rejeita listagem de planos sem token (401)', async () => {
    const response = await app.inject({ method: 'GET', url: '/admin/plans' });
    expect(response.statusCode).toBe(401);
  });
});
