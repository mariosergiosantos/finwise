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

function completeStep(token: string, step: string) {
  return app.inject({ method: 'POST', url: `/auth/onboarding/steps/${step}`, headers: authHeader(token) });
}

describe('Jornada: checklist de onboarding do primeiro acesso', () => {
  it('usuario recem-cadastrado comeca sem nenhum passo concluido', async () => {
    const user = await registerUser(app);

    const res = await app.inject({ method: 'GET', url: '/auth/me', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(200);
    expect(res.json().onboarding).toEqual({
      completedSteps: [],
      completedAt: null,
      dismissedAt: null,
    });
  });

  it('conclui os quatro passos e encerra o onboarding no ultimo', async () => {
    const user = await registerUser(app);

    for (const step of ['account', 'categories', 'transaction']) {
      const res = await completeStep(user.token, step);
      expect(res.statusCode).toBe(200);
      expect(res.json().completedAt).toBeNull();
    }

    const last = await completeStep(user.token, 'budget');
    expect(last.statusCode).toBe(200);
    expect(last.json().completedSteps).toEqual(['account', 'categories', 'transaction', 'budget']);
    expect(last.json().completedAt).not.toBeNull();

    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: authHeader(user.token) });
    expect(me.json().onboarding.completedAt).toBe(last.json().completedAt);

    const profile = await prisma.profile.findUnique({ where: { userId: user.userId } });
    expect(profile?.onboardingSteps).toEqual(['account', 'categories', 'transaction', 'budget']);
  });

  it('repetir um passo ja concluido nao duplica nem altera a data de conclusao', async () => {
    const user = await registerUser(app);

    for (const step of ['account', 'categories', 'transaction', 'budget']) {
      await completeStep(user.token, step);
    }
    const before = await app.inject({ method: 'GET', url: '/auth/me', headers: authHeader(user.token) });

    const again = await completeStep(user.token, 'budget');

    expect(again.statusCode).toBe(200);
    expect(again.json().completedSteps).toEqual(['account', 'categories', 'transaction', 'budget']);
    expect(again.json().completedAt).toBe(before.json().onboarding.completedAt);
  });

  it('dispensa o checklist preservando os passos ja concluidos', async () => {
    const user = await registerUser(app);
    await completeStep(user.token, 'account');

    const res = await app.inject({ method: 'POST', url: '/auth/onboarding/dismiss', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(200);
    expect(res.json().completedSteps).toEqual(['account']);
    expect(res.json().dismissedAt).not.toBeNull();

    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: authHeader(user.token) });
    expect(me.json().onboarding.dismissedAt).toBe(res.json().dismissedAt);
  });

  it('dispensar duas vezes mantem a data da primeira dispensa', async () => {
    const user = await registerUser(app);

    const first = await app.inject({ method: 'POST', url: '/auth/onboarding/dismiss', headers: authHeader(user.token) });
    const second = await app.inject({ method: 'POST', url: '/auth/onboarding/dismiss', headers: authHeader(user.token) });

    expect(second.json().dismissedAt).toBe(first.json().dismissedAt);
  });

  it('rejeita passo desconhecido (400)', async () => {
    const user = await registerUser(app);

    const res = await completeStep(user.token, 'passo-inexistente');

    expect(res.statusCode).toBe(400);
  });

  it('bloqueia as rotas de onboarding sem token (401)', async () => {
    const step = await app.inject({ method: 'POST', url: '/auth/onboarding/steps/account' });
    const dismiss = await app.inject({ method: 'POST', url: '/auth/onboarding/dismiss' });

    expect(step.statusCode).toBe(401);
    expect(dismiss.statusCode).toBe(401);
  });

  it('nao vaza o estado de onboarding de um usuario para outro', async () => {
    const alice = await registerUser(app);
    const bob = await registerUser(app);

    await completeStep(alice.token, 'account');

    const bobMe = await app.inject({ method: 'GET', url: '/auth/me', headers: authHeader(bob.token) });
    expect(bobMe.json().onboarding.completedSteps).toEqual([]);
  });
});
