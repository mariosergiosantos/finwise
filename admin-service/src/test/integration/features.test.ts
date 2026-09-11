import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma-admin';
import {
  startIntegrationRuntime,
  resetIntegrationDatabase,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { seedAndLoginAdmin, authHeader } from './helpers/auth';
import { resetWiremock, stubJson, sampleFeature } from './helpers/wiremock';

describe('Jornada: Features (via billing stub)', () => {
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

  it('lista features repassando a resposta do billing-service (qualquer admin autenticado)', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });
    const feature = sampleFeature({ key: 'ai_categorization', label: 'Categorização por IA' });
    await stubJson(WIREMOCK_URL, 'GET', { urlPath: '/internal/admin/features' }, 200, [feature]);

    const response = await app.inject({
      method: 'GET',
      url: '/admin/features',
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as Array<{ key: string }>;
    expect(body).toHaveLength(1);
    expect(body[0].key).toBe('ai_categorization');
  });

  it('SUPERADMIN cria feature repassando o body ao billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    const created = sampleFeature({ key: 'export_pdf', label: 'Exportar PDF' });
    await stubJson(WIREMOCK_URL, 'POST', { urlPath: '/internal/admin/features' }, 201, created);

    const response = await app.inject({
      method: 'POST',
      url: '/admin/features',
      headers: authHeader(admin.accessToken),
      payload: { key: 'export_pdf', label: 'Exportar PDF' },
    });

    expect([200, 201]).toContain(response.statusCode);
    expect(response.json().key).toBe('export_pdf');
  });

  it('SUPERADMIN atualiza feature (PUT) via billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    const updated = sampleFeature({ label: 'Categorização por IA (beta)' });
    await stubJson(
      WIREMOCK_URL,
      'PUT',
      { urlPathPattern: '/internal/admin/features/[^/]+' },
      200,
      updated,
    );

    const response = await app.inject({
      method: 'PUT',
      url: '/admin/features/88888888-8888-4888-8888-888888888888',
      headers: authHeader(admin.accessToken),
      payload: { label: 'Categorização por IA (beta)' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().label).toBe('Categorização por IA (beta)');
  });

  it('SUPERADMIN remove feature (DELETE) via billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    await stubJson(
      WIREMOCK_URL,
      'DELETE',
      { urlPathPattern: '/internal/admin/features/[^/]+' },
      204,
    );

    const response = await app.inject({
      method: 'DELETE',
      url: '/admin/features/88888888-8888-4888-8888-888888888888',
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(204);
  });

  it('SUPPORT não pode criar feature (403, sem tocar no billing)', async () => {
    const support = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });

    const response = await app.inject({
      method: 'POST',
      url: '/admin/features',
      headers: authHeader(support.accessToken),
      payload: { key: 'export_pdf', label: 'Exportar PDF' },
    });
    expect(response.statusCode).toBe(403);
  });

  it('rejeita listagem de features sem token (401)', async () => {
    const response = await app.inject({ method: 'GET', url: '/admin/features' });
    expect(response.statusCode).toBe(401);
  });
});
