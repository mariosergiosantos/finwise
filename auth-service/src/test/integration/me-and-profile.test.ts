import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser, authHeader } from './helpers/auth';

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

describe('Jornada: /me com currentPlan do billing (stub)', () => {
  it('retorna o usuário com currentPlan vindo do billing-service stubado (PRO)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({ method: 'GET', url: '/auth/me', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ email: user.email });
    // PRO confirma que o billing real (stub) foi consultado, não o fallback FREE.
    expect(body.currentPlan.effectivePlanType).toBe('PRO');
    expect(body.currentPlan.planName).toBe('Pro');
  });

  it('bloqueia /me sem token (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ message: 'Unauthorized' });
  });
});

describe('Jornada: atualização de perfil e senha', () => {
  it('atualiza o displayName do perfil', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'PUT',
      url: '/auth/me',
      headers: authHeader(user.token),
      payload: { displayName: 'Nome Atualizado' },
    });
    expect(res.statusCode).toBe(200);

    const profile = await prisma.profile.findUnique({ where: { userId: user.userId } });
    expect(profile?.displayName).toBe('Nome Atualizado');
  });

  it('troca a senha e permite login com a nova senha', async () => {
    const user = await registerUser(app);

    const change = await app.inject({
      method: 'PUT',
      url: '/auth/password',
      headers: authHeader(user.token),
      payload: { currentPassword: user.password, newPassword: 'nova-senha-123' },
    });
    expect(change.statusCode).toBe(204);

    const loginNew = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: 'nova-senha-123' },
    });
    expect(loginNew.statusCode).toBe(200);
  });

  it('rejeita troca de senha com senha atual incorreta (400)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'PUT',
      url: '/auth/password',
      headers: authHeader(user.token),
      payload: { currentPassword: 'errada', newPassword: 'nova-senha-123' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('rejeita troca de senha com nova senha fraca (achado 12, 400)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'PUT',
      url: '/auth/password',
      headers: authHeader(user.token),
      payload: { currentPassword: user.password, newPassword: '12345678' },
    });
    expect(res.statusCode).toBe(400);
  });
});
