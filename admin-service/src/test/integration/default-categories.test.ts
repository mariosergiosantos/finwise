import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma-admin';
import {
  startIntegrationRuntime,
  resetIntegrationDatabase,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { seedAndLoginAdmin, authHeader } from './helpers/auth';
import { resetWiremock, stubJson, sampleSystemCategory } from './helpers/wiremock';

describe('Jornada: Categorias padrão (via core-finance stub)', () => {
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

  it('lista categorias padrão repassando a resposta do core-finance', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });
    await stubJson(
      WIREMOCK_URL,
      'GET',
      { urlPath: '/internal/admin/categories/' },
      200,
      [sampleSystemCategory({ name: 'Transporte' })],
    );

    const response = await app.inject({
      method: 'GET',
      url: '/admin/default-categories',
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as Array<{ name: string }>;
    expect(body[0].name).toBe('Transporte');
  });

  it('SUPERADMIN cria categoria padrão e grava audit log', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    const created = sampleSystemCategory({ name: 'Lazer' });
    await stubJson(
      WIREMOCK_URL,
      'POST',
      { urlPath: '/internal/admin/categories/' },
      201,
      created,
    );

    const response = await app.inject({
      method: 'POST',
      url: '/admin/default-categories',
      headers: authHeader(admin.accessToken),
      payload: { name: 'Lazer', ruleType: 'LIFESTYLE', transactionType: 'expense' },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().name).toBe('Lazer');

    // audit log persistido em AdminAuditLog
    const audit = await prisma.adminAuditLog.findFirst({
      where: { action: 'default_category.created', adminId: admin.id },
    });
    expect(audit).not.toBeNull();
    expect(audit?.targetType).toBe('Category');
    expect(audit?.targetId).toBe(created.id);
  });

  it('SUPPORT não pode criar categoria padrão (403)', async () => {
    const support = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });

    const response = await app.inject({
      method: 'POST',
      url: '/admin/default-categories',
      headers: authHeader(support.accessToken),
      payload: { name: 'Lazer' },
    });
    expect(response.statusCode).toBe(403);

    // nenhuma auditoria de criacao deve ter sido escrita
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'default_category.created' } });
    expect(audit).toBeNull();
  });

  it('rejeita listagem de categorias sem token (401)', async () => {
    const response = await app.inject({ method: 'GET', url: '/admin/default-categories' });
    expect(response.statusCode).toBe(401);
  });
});
