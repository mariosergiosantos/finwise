import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma-admin';
import {
  startIntegrationRuntime,
  resetIntegrationDatabase,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { seedAndLoginAdmin, authHeader } from './helpers/auth';
import { resetWiremock, stubJson, sampleSubscription } from './helpers/wiremock';

const USER_ID = '66666666-6666-4666-8666-666666666666';

describe('Jornada: Suporte a usuários (via billing stub)', () => {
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

  it('consulta a assinatura de um usuário via billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });
    await stubJson(
      WIREMOCK_URL,
      'GET',
      { urlPathPattern: '/internal/admin/users/[^/]+/subscription' },
      200,
      sampleSubscription({ userId: USER_ID }),
    );

    const response = await app.inject({
      method: 'GET',
      url: `/admin/users/${USER_ID}/subscription`,
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().userId).toBe(USER_ID);
  });

  it('SUPERADMIN força (override) o plano de um usuário e grava audit log', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    await stubJson(
      WIREMOCK_URL,
      'POST',
      { urlPathPattern: '/internal/admin/users/[^/]+/subscription/override' },
      200,
      sampleSubscription({ userId: USER_ID, status: 'ACTIVE' }),
    );

    const response = await app.inject({
      method: 'POST',
      url: `/admin/users/${USER_ID}/subscription/override`,
      headers: authHeader(admin.accessToken),
      payload: {
        planId: '11111111-1111-4111-8111-111111111111',
        reason: 'Cortesia de suporte',
      },
    });

    expect(response.statusCode).toBe(200);

    const audit = await prisma.adminAuditLog.findFirst({
      where: { action: 'subscription.overridden', adminId: admin.id },
    });
    expect(audit).not.toBeNull();
    expect(audit?.targetType).toBe('UserSubscription');
    expect(audit?.targetId).toBe(USER_ID);
  });

  it('SUPPORT não pode forçar override de plano (403)', async () => {
    const support = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });

    const response = await app.inject({
      method: 'POST',
      url: `/admin/users/${USER_ID}/subscription/override`,
      headers: authHeader(support.accessToken),
      payload: { planId: '11111111-1111-4111-8111-111111111111', reason: 'tentativa' },
    });
    expect(response.statusCode).toBe(403);
  });

  it('lista o audit log (auditoria persistida em AdminAuditLog)', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });
    // o login do proprio admin ja gerou um registro auth.login

    const response = await app.inject({
      method: 'GET',
      url: '/admin/audit-log',
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(body.logs.some((l: { action: string }) => l.action === 'auth.login')).toBe(true);
  });

  it('rejeita consulta de assinatura sem token (401)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/admin/users/${USER_ID}/subscription`,
    });
    expect(response.statusCode).toBe(401);
  });
});
