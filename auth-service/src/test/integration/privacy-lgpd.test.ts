import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser, authHeader } from './helpers/auth';

let app: FastifyInstance;
let prisma: PrismaClient;

async function waitForExportReady(token: string, exportId: string, attempts = 30) {
  for (let i = 0; i < attempts; i++) {
    const list = await app.inject({ method: 'GET', url: '/me/export/requests', headers: authHeader(token) });
    const item = (list.json() as Array<{ id: string; status: string }>).find((r) => r.id === exportId);
    if (item && item.status === 'ready') return item;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('Export não ficou pronto a tempo');
}

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

describe('Jornada: consentimentos LGPD', () => {
  it('retorna consentimentos padrão (todos false) e os atualiza com trilha de auditoria', async () => {
    const user = await registerUser(app);

    const initial = await app.inject({ method: 'GET', url: '/me/consents', headers: authHeader(user.token) });
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toMatchObject({ cookiesFunctional: false, aiProcessing: false });

    const update = await app.inject({
      method: 'POST',
      url: '/me/consents',
      headers: authHeader(user.token),
      payload: { aiProcessing: true, cookiesAnalytics: true },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json()).toMatchObject({ aiProcessing: true, cookiesAnalytics: true });

    const logs = await prisma.consentLog.count({ where: { userId: user.userId } });
    expect(logs).toBeGreaterThanOrEqual(1);
  });
});

describe('Jornada: exportação de dados', () => {
  it('cria, processa e disponibiliza o download da exportação', async () => {
    const user = await registerUser(app);

    const create = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    expect(create.statusCode).toBe(201);
    const exportId = create.json().id as string;
    expect(create.json()).toMatchObject({ status: 'pending' });

    await waitForExportReady(user.token, exportId);

    const download = await app.inject({
      method: 'GET',
      url: `/me/export/download/${exportId}`,
      headers: authHeader(user.token),
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toContain('application/gzip');
  });

  it('aplica rate limit de uma exportação por 24h (429 na segunda)', async () => {
    const user = await registerUser(app);
    const first = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    expect(second.statusCode).toBe(429);
  });
});

describe('Jornada: exclusão de conta (LGPD)', () => {
  it('faz soft-delete, revoga refresh tokens e bloqueia login e access token posteriores', async () => {
    const user = await registerUser(app);

    const del = await app.inject({ method: 'DELETE', url: '/me', headers: authHeader(user.token) });
    expect(del.statusCode).toBe(204);

    const dbUser = await prisma.user.findUnique({ where: { id: user.userId } });
    expect(dbUser?.deletedAt).not.toBeNull();

    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: user.password },
    });
    expect(login.statusCode).toBe(400);

    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: authHeader(user.token) });
    expect(me.statusCode).toBe(401);

    const consents = await app.inject({ method: 'GET', url: '/me/consents', headers: authHeader(user.token) });
    expect(consents.statusCode).toBe(401);
  });

  it('grava a marca de revogacao do access token no Redis (achado 7)', async () => {
    const user = await registerUser(app);

    const del = await app.inject({ method: 'DELETE', url: '/me', headers: authHeader(user.token) });
    expect(del.statusCode).toBe(204);

    const { redis } = await import('../../lib/redis');
    const revoked = await redis.get(`revoked_user:${user.userId}`);
    expect(revoked).toBe('1');

    const ttl = await redis.ttl(`revoked_user:${user.userId}`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(15 * 60);
  });
});
