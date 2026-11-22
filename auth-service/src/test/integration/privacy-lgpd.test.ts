import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { registerUser, authHeader } from './helpers/auth';
import { startDownstream, type Downstream } from './helpers/downstream';
import { clearWiremockRequests, countWiremockRequests, stubBillingUserData } from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;
let downstream: Downstream;

const BILLING_URL = process.env.BILLING_SERVICE_URL as string;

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
  downstream = await startDownstream();
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
  await downstream.stop();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  downstream.calls.length = 0;
  downstream.failing.clear();
  // O stub mais recente vale: cada teste recomeca com o billing saudavel (e pode sobrescrever).
  await clearWiremockRequests(BILLING_URL);
  await stubBillingUserData(BILLING_URL);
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

async function readExport(token: string, exportId: string) {
  const download = await app.inject({ method: 'GET', url: `/me/export/download/${exportId}`, headers: authHeader(token) });
  expect(download.statusCode).toBe(200);
  return JSON.parse(zlib.gunzipSync(download.rawPayload).toString('utf8'));
}

describe('Jornada: exportacao reune os dados de todos os servicos', () => {
  it('o pacote traz o que cada servico guarda, sob o nome dele', async () => {
    const user = await registerUser(app);

    const create = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    await waitForExportReady(user.token, create.json().id);

    const exported = await readExport(user.token, create.json().id);
    expect(exported.auth.profile.email).toBe(user.email);
    expect(Object.keys(exported.domains).sort()).toEqual([
      'ai-service', 'billing-service', 'core-finance-service', 'notification-service',
    ]);
    expect(exported.domains['core-finance-service']).toEqual({ guardadoPor: 'core-finance-service' });
    expect(exported.domains['billing-service']).toEqual({ subscription: { plan: 'PRO' } });
    expect(exported).not.toHaveProperty('pendingFederatedDomains');

    // As notificacoes foram pedidas por e-mail, no corpo, e nao pela URL.
    const notificationCall = downstream.calls.find((call) => call.service === 'notification-service');
    expect(notificationCall).toMatchObject({ method: 'POST', path: '/internal/subject-data/export', body: { recipients: [user.email] } });
  });

  it('se um servico estiver fora do ar o pedido falha (nao sai pacote incompleto) e a pessoa pode tentar de novo', async () => {
    const user = await registerUser(app);
    downstream.failing.add('ai-service');

    const first = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    expect(first.statusCode).toBe(201);
    for (let i = 0; i < 30; i++) {
      const row = await prisma.dataExportRequest.findUnique({ where: { id: first.json().id } });
      if (row?.status === 'failed') break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const failed = await prisma.dataExportRequest.findUnique({ where: { id: first.json().id } });
    expect(failed).toMatchObject({ status: 'failed', filePath: null });
    expect(failed?.error).toContain('ai-service');

    // Pedido que falhou nao conta no limite de 24h: o servico volta e a pessoa tenta de novo.
    downstream.failing.clear();
    const retry = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    expect(retry.statusCode).toBe(201);
    await waitForExportReady(user.token, retry.json().id);
  });
});

describe('Jornada: excluir a conta encerra a cobranca', () => {
  it('cancela a assinatura no billing ao excluir', async () => {
    const user = await registerUser(app);

    const del = await app.inject({ method: 'DELETE', url: '/me', headers: authHeader(user.token) });

    expect(del.statusCode).toBe(204);
    expect(await countWiremockRequests(BILLING_URL, 'POST', `/internal/users/${user.userId}/cancel-subscription`)).toBe(1);
  });

  it('se o billing nao conseguir cancelar, a conta NAO e excluida e a pessoa e avisada (503)', async () => {
    const user = await registerUser(app);
    await stubBillingUserData(BILLING_URL, { cancel: 502 });

    const del = await app.inject({ method: 'DELETE', url: '/me', headers: authHeader(user.token) });

    expect(del.statusCode).toBe(503);
    expect(del.json().message).toContain('a conta não foi excluída');
    expect((await prisma.user.findUnique({ where: { id: user.userId } }))?.deletedAt).toBeNull();

    // Segue usando a conta normalmente.
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: user.email, password: user.password } });
    expect(login.statusCode).toBe(200);
  });

  it('tira a pessoa do grupo familiar no billing ao excluir (AUTH-04)', async () => {
    const user = await registerUser(app);

    const del = await app.inject({ method: 'DELETE', url: '/me', headers: authHeader(user.token) });

    expect(del.statusCode).toBe(204);
    expect(await countWiremockRequests(BILLING_URL, 'POST', `/internal/users/${user.userId}/leave-family`)).toBe(1);
  });

  it('se o billing nao conseguir tirar do grupo, a conta NAO e excluida (503)', async () => {
    const user = await registerUser(app);
    await stubBillingUserData(BILLING_URL, { leaveFamily: 502 });

    const del = await app.inject({ method: 'DELETE', url: '/me', headers: authHeader(user.token) });

    expect(del.statusCode).toBe(503);
    expect(del.json().message).toContain('grupo familiar');
    expect((await prisma.user.findUnique({ where: { id: user.userId } }))?.deletedAt).toBeNull();
  });
});

describe('Jornada: apagamento definitivo depois dos 30 dias', () => {
  async function deleteAccountAndExpire(user: { token: string; userId: string }, daysAgo: number) {
    const del = await app.inject({ method: 'DELETE', url: '/me', headers: authHeader(user.token) });
    expect(del.statusCode).toBe(204);
    await prisma.user.update({
      where: { id: user.userId },
      data: { purgeScheduledAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000) },
    });
  }

  async function runPurge() {
    const { purgeService } = await import('../../modules/privacy/purge.service');
    return purgeService.runDue();
  }

  it('apaga em todos os servicos e so depois remove o usuario, com perfil, consentimentos e arquivos de exportacao', async () => {
    const user = await registerUser(app);
    const create = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    await waitForExportReady(user.token, create.json().id);
    const exportFile = (await prisma.dataExportRequest.findUniqueOrThrow({ where: { id: create.json().id } })).filePath as string;
    expect(fs.existsSync(exportFile)).toBe(true);
    const consent = await app.inject({ method: 'POST', url: '/me/consents', headers: authHeader(user.token), payload: { aiProcessing: true } });
    expect(consent.statusCode).toBe(200);
    expect(await prisma.consentLog.count({ where: { userId: user.userId } })).toBeGreaterThan(0);
    await deleteAccountAndExpire(user, 1);
    downstream.calls.length = 0;

    const result = await runPurge();

    expect(result).toMatchObject({ purged: 1, failed: 0 });
    // Cada servico recebeu o pedido de eliminacao.
    const purged = downstream.calls.filter((call) => call.method === 'DELETE' || call.path.endsWith('/purge'));
    expect(purged.map((call) => call.service).sort()).toEqual(['ai-service', 'core-finance-service', 'notification-service']);
    expect(await countWiremockRequests(BILLING_URL, 'DELETE', `/internal/users/${user.userId}`)).toBe(1);
    expect(downstream.calls.find((call) => call.service === 'notification-service' && call.path.endsWith('/purge'))?.body).toEqual({ recipients: [user.email] });
    // E o auth-service apagou o usuario e tudo que dependia dele.
    expect(await prisma.user.findUnique({ where: { id: user.userId } })).toBeNull();
    expect(await prisma.profile.count({ where: { userId: user.userId } })).toBe(0);
    expect(await prisma.userConsent.count({ where: { userId: user.userId } })).toBe(0);
    expect(await prisma.consentLog.count({ where: { userId: user.userId } })).toBe(0);
    expect(await prisma.dataExportRequest.count({ where: { userId: user.userId } })).toBe(0);
    expect(fs.existsSync(exportFile)).toBe(false);
  });

  it('antes do prazo nao apaga nada', async () => {
    const user = await registerUser(app);
    const del = await app.inject({ method: 'DELETE', url: '/me', headers: authHeader(user.token) });
    expect(del.statusCode).toBe(204);
    downstream.calls.length = 0;

    const result = await runPurge();

    expect(result).toEqual({ due: 0, purged: 0, failed: 0 });
    expect(downstream.calls).toEqual([]);
    expect(await prisma.user.findUnique({ where: { id: user.userId } })).not.toBeNull();
  });

  it('conta que nao foi excluida nunca e apagada, mesmo com data de apagamento vencida', async () => {
    const user = await registerUser(app);
    await prisma.user.update({ where: { id: user.userId }, data: { purgeScheduledAt: new Date(Date.now() - 1000) } });

    expect(await runPurge()).toEqual({ due: 0, purged: 0, failed: 0 });
    expect(await prisma.user.findUnique({ where: { id: user.userId } })).not.toBeNull();
  });

  it('se um servico falhar, o usuario fica (e nada mais e perdido) e a proxima rodada conclui', async () => {
    const user = await registerUser(app);
    await deleteAccountAndExpire(user, 1);
    downstream.failing.add('ai-service');

    const first = await runPurge();

    expect(first).toMatchObject({ purged: 0, failed: 1 });
    expect(await prisma.user.findUnique({ where: { id: user.userId } })).not.toBeNull();

    downstream.failing.clear();
    downstream.calls.length = 0;
    const second = await runPurge();

    expect(second).toMatchObject({ purged: 1, failed: 0 });
    expect(await prisma.user.findUnique({ where: { id: user.userId } })).toBeNull();
    // Repetir a eliminacao nos servicos que ja tinham apagado e seguro (idempotente).
    expect(downstream.calls.filter((call) => call.service === 'core-finance-service' && call.method === 'DELETE')).toHaveLength(1);
  });

  it('billing fora do ar tambem segura o apagamento', async () => {
    const user = await registerUser(app);
    await deleteAccountAndExpire(user, 1);
    await stubBillingUserData(BILLING_URL, { purge: 502 });

    expect(await runPurge()).toMatchObject({ purged: 0, failed: 1 });
    expect(await prisma.user.findUnique({ where: { id: user.userId } })).not.toBeNull();
  });
});

describe('Jornada: exportação vencida sai do disco', () => {
  async function runExpiry() {
    const { purgeService } = await import('../../modules/privacy/purge.service');
    return purgeService.purgeExpiredExports();
  }

  it('o arquivo com link vencido é apagado, o pedido continua e o download passa a dar 410', async () => {
    const user = await registerUser(app);
    const create = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    await waitForExportReady(user.token, create.json().id);
    const row = await prisma.dataExportRequest.findUniqueOrThrow({ where: { id: create.json().id } });
    const file = row.filePath as string;
    expect(fs.existsSync(file)).toBe(true);
    await prisma.dataExportRequest.update({ where: { id: row.id }, data: { expiresAt: new Date(Date.now() - 1000) } });

    expect(await runExpiry()).toBe(1);

    expect(fs.existsSync(file)).toBe(false);
    const after = await prisma.dataExportRequest.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.filePath).toBeNull();
    const download = await app.inject({ method: 'GET', url: `/me/export/download/${row.id}`, headers: authHeader(user.token) });
    expect(download.statusCode).toBe(410);
    // O pedido segue valendo para o limite de 1 por dia.
    const again = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    expect(again.statusCode).toBe(429);
  });

  it('arquivo dentro do prazo não é tocado', async () => {
    const user = await registerUser(app);
    const create = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    await waitForExportReady(user.token, create.json().id);
    const file = (await prisma.dataExportRequest.findUniqueOrThrow({ where: { id: create.json().id } })).filePath as string;

    expect(await runExpiry()).toBe(0);

    expect(fs.existsSync(file)).toBe(true);
  });
});
