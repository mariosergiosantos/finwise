import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser, authHeader } from './helpers/auth';
import { findNotificationRequests } from './helpers/notification-stream';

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

async function latestCode(email: string): Promise<string> {
  const requests = await findNotificationRequests();
  const mine = requests.filter((r) => r.templateKey === 'email-verification-code' && r.recipient === email);
  expect(mine.length).toBeGreaterThan(0);
  return String(mine[mine.length - 1].templateData.code);
}

async function me(token: string) {
  const res = await app.inject({ method: 'GET', url: '/auth/me', headers: authHeader(token) });
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe('Jornada: confirmação de e-mail', () => {
  it('o cadastro já envia o código e a conta nasce não confirmada', async () => {
    const user = await registerUser(app);

    expect((await me(user.token)).emailVerified).toBe(false);
    expect(await latestCode(user.email)).toMatch(/^\d{6}$/);
  });

  it('o código recebido por e-mail confirma a conta, e só uma vez', async () => {
    const user = await registerUser(app);
    const code = await latestCode(user.email);

    const confirm = await app.inject({
      method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(user.token), payload: { code },
    });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.json()).toMatchObject({ emailVerified: true });
    expect((await me(user.token)).emailVerified).toBe(true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.userId } })).emailVerifiedAt).not.toBeNull();

    // Depois de confirmado, o reenvio não manda e-mail novo.
    const before = (await findNotificationRequests()).filter((r) => r.templateKey === 'email-verification-code').length;
    const resend = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader(user.token) });
    expect(resend.statusCode).toBe(200);
    expect(resend.json()).toMatchObject({ emailVerified: true });
    expect((await findNotificationRequests()).filter((r) => r.templateKey === 'email-verification-code')).toHaveLength(before);
  });

  it('código errado é recusado (400, não derruba a sessão) e não confirma', async () => {
    const user = await registerUser(app);
    const real = await latestCode(user.email);
    const wrong = real === '000000' ? '000001' : '000000';

    const res = await app.inject({
      method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(user.token), payload: { code: wrong },
    });

    expect(res.statusCode).toBe(400);
    expect((await me(user.token)).emailVerified).toBe(false);
  });

  it('5 erros seguidos descartam o código: nem o certo vale mais, até pedir outro', async () => {
    const user = await registerUser(app);
    const real = await latestCode(user.email);
    const wrong = real === '000000' ? '000001' : '000000';

    for (let i = 0; i < 5; i++) {
      await app.inject({ method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(user.token), payload: { code: wrong } });
    }
    const afterLockout = await app.inject({
      method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(user.token), payload: { code: real },
    });

    expect(afterLockout.statusCode).toBe(400);
    expect((await me(user.token)).emailVerified).toBe(false);
  });

  it('reenviar logo depois do cadastro cai no intervalo de 60 s (429 com Retry-After)', async () => {
    const user = await registerUser(app);

    const resend = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader(user.token) });

    expect(resend.statusCode).toBe(429);
    expect(Number(resend.headers['retry-after'])).toBeGreaterThan(0);
    expect(resend.json()).toMatchObject({ reason: 'cooldown' });
  });

  it('depois do intervalo, o reenvio gera um código novo e o antigo deixa de valer', async () => {
    const user = await registerUser(app);
    const first = await latestCode(user.email);
    const { redis } = await import('../../lib/redis');
    await redis.del(`email_verify_cooldown:${user.userId}`);

    const resend = await app.inject({ method: 'POST', url: '/auth/email-verification/send', headers: authHeader(user.token) });
    expect(resend.statusCode).toBe(202);
    const second = await latestCode(user.email);

    const stale = first === second ? null : await app.inject({
      method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(user.token), payload: { code: first },
    });
    if (stale) expect(stale.statusCode).toBe(400);
    const ok = await app.inject({
      method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(user.token), payload: { code: second },
    });
    expect(ok.statusCode).toBe(200);
  });

  it('o código de um usuário não confirma outro', async () => {
    const maria = await registerUser(app);
    const joao = await registerUser(app);
    const mariaCode = await latestCode(maria.email);

    const res = await app.inject({
      method: 'POST', url: '/auth/email-verification/confirm', headers: authHeader(joao.token), payload: { code: mariaCode },
    });

    expect(res.statusCode).toBe(400);
    expect((await me(joao.token)).emailVerified).toBe(false);
  });

  it('exige autenticação', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/email-verification/send' });
    expect(res.statusCode).toBe(401);
  });
});
