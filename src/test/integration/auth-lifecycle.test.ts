import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser, uniqueEmail, authHeader } from './helpers/auth';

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
  });

  it('rejeita cadastro com e-mail duplicado (400)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: user.email, password: 'outra-123', currency: 'BRL', termsAcceptedAt: new Date().toISOString() },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ message: 'User already exists.' });
  });

  it('faz login com sucesso e retorna tokens', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: user.password },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveProperty('token');
    expect(res.json()).toHaveProperty('refreshToken');
  });

  it('rejeita login com senha incorreta (400)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: 'errada' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ message: 'Invalid credentials.' });
  });
});

describe('Jornada: rotação de refresh token e logout', () => {
  it('renova tokens e invalida o refresh token antigo', async () => {
    const user = await registerUser(app);

    const refreshed = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    expect(refreshed.statusCode).toBe(200);
    const newRefresh = refreshed.json().refreshToken as string;
    expect(newRefresh).not.toBe(user.refreshToken);

    const reuseOld = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    expect(reuseOld.statusCode).toBe(401);
  });

  it('logout revoga o refresh token', async () => {
    const user = await registerUser(app);

    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { refreshToken: user.refreshToken },
    });
    expect(logout.statusCode).toBe(204);

    const afterLogout = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    expect(afterLogout.statusCode).toBe(401);
  });
});
