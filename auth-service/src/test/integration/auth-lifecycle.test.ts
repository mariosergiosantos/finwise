import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser, uniqueEmail } from './helpers/auth';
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

describe('Jornada: smoke do harness', () => {
  it('GET /health responde ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok' });
  });

  it('registra múltiplos usuários sem rate limit (allowList em integração)', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: uniqueEmail(), password: 'senha-123', currency: 'BRL', termsAcceptedAt: new Date().toISOString() },
      });
      expect(res.statusCode).toBe(201);
    }
  });
});

describe('Jornada: nome no cadastro', () => {
  async function registerWith(extra: Record<string, unknown>) {
    const email = uniqueEmail();
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: 'senha-123', currency: 'BRL', termsAcceptedAt: new Date().toISOString(), ...extra },
    });
    return { email, res };
  }

  it('o nome informado vira o nome do perfil, no /auth/me e no e-mail de boas-vindas', async () => {
    const { email, res } = await registerWith({ displayName: '  Maria Silva ' });
    expect(res.statusCode).toBe(201);

    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: `Bearer ${res.json().token}` } });
    expect(me.json().profile.displayName).toBe('Maria Silva');

    const welcome = (await findNotificationRequests()).find((r) => r.templateKey === 'welcome' && r.recipient === email);
    expect(welcome?.templateData).toMatchObject({ displayName: 'Maria Silva' });
  });

  it('sem nome, o perfil usa o início do e-mail (como antes)', async () => {
    const { email, res } = await registerWith({});
    expect(res.statusCode).toBe(201);

    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: `Bearer ${res.json().token}` } });
    expect(me.json().profile.displayName).toBe(email.split('@')[0]);
  });

  it('rejeita nome em branco com 400 e não cria a conta', async () => {
    const { email, res } = await registerWith({ displayName: '   ' });
    expect(res.statusCode).toBe(400);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });
});

describe('Jornada: cadastro e login', () => {
  it('cadastra novo usuário e persiste no banco', async () => {
    const email = uniqueEmail();
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: 'senha-123', currency: 'BRL', termsAcceptedAt: new Date().toISOString() },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ message: 'Registration successful' });

    const dbUser = await prisma.user.findUnique({ where: { email } });
    expect(dbUser).not.toBeNull();

    const notificationCalls = await findNotificationRequests();
    const welcomeCall = notificationCalls.find((c) => c.recipient === email);
    expect(welcomeCall).toMatchObject({
      channel: 'EMAIL',
      recipient: email,
      templateKey: 'welcome',
    });
  });

  it('rejeita cadastro com e-mail duplicado (400)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: user.email, password: 'outra-123', currency: 'BRL', termsAcceptedAt: new Date().toISOString() },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ message: 'Já existe uma conta com este e-mail.' });
  });

  it('faz login com sucesso e retorna token — refresh via cookie', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: user.password },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveProperty('token');
    expect(res.json()).not.toHaveProperty('refreshToken');
    const cookieHeader = res.headers['set-cookie'] as string | string[];
    const cookieStr = Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader;
    expect(cookieStr).toContain('refresh_token=');
    expect(cookieStr).toContain('HttpOnly');
    expect(cookieStr).toContain('Path=/auth');
  });

  it('rejeita login com senha incorreta (400)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: 'errada' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ message: 'E-mail ou senha incorretos.' });
  });
});

describe('Jornada: politica de senha no cadastro (achado 12)', () => {
  it.each(['123456', 'abcdefgh', '12345678'])(
    'rejeita cadastro com senha fraca: %s (400)',
    async (password) => {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: uniqueEmail(), password, currency: 'BRL', termsAcceptedAt: new Date().toISOString() },
      });
      expect(res.statusCode).toBe(400);
    },
  );

  it('aceita cadastro com senha forte (201)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: uniqueEmail(),
        password: 'SenhaForte1',
        currency: 'BRL',
        termsAcceptedAt: new Date().toISOString(),
      },
    });
    expect(res.statusCode).toBe(201);
  });

  it('permite login de conta legada com senha curta anterior a nova politica', async () => {
    const email = uniqueEmail();
    const legacyPassword = '123456';
    const hashed = await bcrypt.hash(legacyPassword, 10);
    await prisma.user.create({
      data: {
        email,
        password: hashed,
        termsAcceptedAt: new Date(),
        termsVersion: 'v1',
      },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: legacyPassword },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveProperty('token');
  });
});

/** Faz o refresh token parecer emitido ha `msAgo` (o servico deriva a emissao do expiresAt). */
async function ageRefreshToken(token: string, msAgo: number): Promise<void> {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const stored = await prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash } });
  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { expiresAt: new Date(stored.expiresAt.getTime() - msAgo) },
  });
}

describe('Jornada: rotação de refresh token e logout', () => {
  it('renova tokens e invalida o refresh token antigo', async () => {
    const user = await registerUser(app);

    const refreshed = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { Cookie: `refresh_token=${user.refreshTokenCookie}` },
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json()).toHaveProperty('token');
    expect(refreshed.json()).not.toHaveProperty('refreshToken');

    const newCookieHeader = refreshed.headers['set-cookie'] as string | string[];
    const newCookieStr = Array.isArray(newCookieHeader) ? newCookieHeader[0] : newCookieHeader;
    const newRefreshMatch = newCookieStr.match(/refresh_token=([^;]+)/);
    const newRefreshToken = newRefreshMatch?.[1] ?? '';
    expect(newRefreshToken).not.toBe(user.refreshTokenCookie);

    // AUTH-05: fora da janela de corrida entre abas (10 s), reapresentar o token
    // antigo e reuso. Envelhece o sucessor em vez de esperar.
    await ageRefreshToken(newRefreshToken, 60_000);

    const reuseOld = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { Cookie: `refresh_token=${user.refreshTokenCookie}` },
    });
    expect(reuseOld.statusCode).toBe(401);

    // Deteccao de reuso: o sucessor legitimo tambem cai.
    const successorAfterReuse = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { Cookie: `refresh_token=${newRefreshToken}` },
    });
    expect(successorAfterReuse.statusCode).toBe(401);
  });

  it('aceita o mesmo refresh duas vezes quase ao mesmo tempo (duas abas)', async () => {
    const user = await registerUser(app);
    const call = () => app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { Cookie: `refresh_token=${user.refreshTokenCookie}` },
    });

    const [first, second] = await Promise.all([call(), call()]);

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
  });

  it('logout revoga o refresh token e apaga o cookie', async () => {
    const user = await registerUser(app);

    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { Cookie: `refresh_token=${user.refreshTokenCookie}` },
    });
    expect(logout.statusCode).toBe(204);
    const logoutCookie = logout.headers['set-cookie'] as string | string[];
    const logoutCookieStr = Array.isArray(logoutCookie) ? logoutCookie[0] : logoutCookie;
    expect(logoutCookieStr).toMatch(/Max-Age=0|Expires=.*1970/);

    const afterLogout = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { Cookie: `refresh_token=${user.refreshTokenCookie}` },
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('retorna 401 para refresh sem cookie', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/refresh' });
    expect(res.statusCode).toBe(401);
  });
});
