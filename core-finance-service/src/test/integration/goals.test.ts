import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser, seedSystemCategories } from './helpers/auth';
import {
  freeFeatures,
  proFeatures,
  resetWiremock,
  stubAuthUserById,
  stubBillingFeatures,
} from './helpers/wiremock';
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
  await resetWiremock(WIREMOCK_URL);
});

describe('Jornada: criar e listar metas com progresso', () => {
  it('cria meta de poupanca e lista com progresso zerado', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const created = await app.inject({
      method: 'POST',
      url: '/goals',
      headers: authHeader(user.token),
      payload: { name: 'Reserva de emergencia', type: 'savings', targetAmount: 10000 },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      name: 'Reserva de emergencia',
      targetAmount: 10000,
      currentAmount: 0,
      percentage: 0,
      status: 'active',
    });

    const list = await app.inject({
      method: 'GET',
      url: '/goals',
      headers: authHeader(user.token),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);
  });

  it('bloqueia criacao com 402 ao atingir o limite de goals_active do plano FREE', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ goals: 1 }), 'FREE');

    const first = await app.inject({
      method: 'POST',
      url: '/goals',
      headers: authHeader(user.token),
      payload: { name: 'Viagem', targetAmount: 3000 },
    });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({
      method: 'POST',
      url: '/goals',
      headers: authHeader(user.token),
      payload: { name: 'Carro novo', targetAmount: 50000 },
    });
    expect(second.statusCode).toBe(402);
    expect(second.json()).toMatchObject({ featureKey: 'goals_active', limit: 1, current: 1 });
    expect(await prisma.goal.count({ where: { userId: user.userId } })).toBe(1);
  });

  it('meta concluida libera vaga no limite do plano FREE', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ goals: 1 }), 'FREE');

    const created = await app.inject({
      method: 'POST',
      url: '/goals',
      headers: authHeader(user.token),
      payload: { name: 'Viagem', targetAmount: 1000 },
    });
    const goalId = created.json().id;

    await app.inject({
      method: 'POST',
      url: `/goals/${goalId}/complete`,
      headers: authHeader(user.token),
      payload: {},
    });

    const secondAttempt = await app.inject({
      method: 'POST',
      url: '/goals',
      headers: authHeader(user.token),
      payload: { name: 'Nova meta', targetAmount: 500 },
    });
    expect(secondAttempt.statusCode).toBe(201);
  });

  it('exige autenticacao (401 sem token)', async () => {
    const res = await app.inject({ method: 'GET', url: '/goals' });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: seguranca - categoryId de outro usuario (IDOR)', () => {
  it('rejeita create com categoria privada de outro usuario', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, intruder.userId, proFeatures());
    const privateCategory = await prisma.category.create({
      data: { name: 'Categoria Privada do Dono', userId: owner.userId, isSystem: false },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/goals',
      headers: authHeader(intruder.token),
      payload: { name: 'Meta invasora', targetAmount: 1000, categoryId: privateCategory.id },
    });
    expect(res.statusCode).toBe(400);
    expect(await prisma.goal.count({ where: { userId: intruder.userId } })).toBe(0);
  });

  it('rejeita update com categoria privada de outro usuario', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    const privateCategory = await prisma.category.create({
      data: { name: 'Categoria Privada do Dono', userId: owner.userId, isSystem: false },
    });
    const goal = await prisma.goal.create({
      data: { userId: intruder.userId, name: 'Minha meta', type: 'savings', targetAmount: 1000 },
    });

    const res = await app.inject({
      method: 'PUT',
      url: `/goals/${goal.id}`,
      headers: authHeader(intruder.token),
      payload: { categoryId: privateCategory.id },
    });
    expect(res.statusCode).toBe(400);
    expect((await prisma.goal.findUnique({ where: { id: goal.id } }))?.categoryId).toBeNull();
  });

  it('aceita create e update com categoria de sistema ou propria do usuario', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const ownCategory = await prisma.category.create({
      data: { name: 'Minha Categoria', userId: user.userId, isSystem: false },
    });

    const created = await app.inject({
      method: 'POST',
      url: '/goals',
      headers: authHeader(user.token),
      payload: { name: 'Meta com categoria de sistema', targetAmount: 1000, categoryId: cats.parentId },
    });
    expect(created.statusCode).toBe(201);

    const updated = await app.inject({
      method: 'PUT',
      url: `/goals/${created.json().id}`,
      headers: authHeader(user.token),
      payload: { categoryId: ownCategory.id },
    });
    expect(updated.statusCode).toBe(200);
  });
});

describe('Jornada: aportes manuais e conclusao automatica', () => {
  it('registra aporte, atualiza progresso e conclui automaticamente ao atingir o alvo', async () => {
    const user = makeUser(app);
    const goal = await prisma.goal.create({
      data: { userId: user.userId, name: 'Reserva', type: 'savings', targetAmount: 1000 },
    });

    const partial = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/contributions`,
      headers: authHeader(user.token),
      payload: { amount: 400 },
    });
    expect(partial.statusCode).toBe(201);
    expect(partial.json().goal).toMatchObject({ status: 'active', currentAmount: 400, percentage: 40 });

    const final = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/contributions`,
      headers: authHeader(user.token),
      payload: { amount: 600 },
    });
    expect(final.statusCode).toBe(201);
    expect(final.json().goal).toMatchObject({ status: 'completed', currentAmount: 1000, percentage: 100 });
    expect(final.json().goal.completedAt).not.toBeNull();

    const dbGoal = await prisma.goal.findUnique({ where: { id: goal.id } });
    expect(dbGoal?.status).toBe('completed');
  });

  it('retorna 409 ao tentar aportar em meta de progresso derivado', async () => {
    const user = makeUser(app);
    const goal = await prisma.goal.create({
      data: { userId: user.userId, name: 'Limite de delivery', type: 'spending_limit', targetAmount: 500 },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/contributions`,
      headers: authHeader(user.token),
      payload: { amount: 100 },
    });
    expect(res.statusCode).toBe(409);
  });

  it('retorna 404 ao aportar em meta inexistente', async () => {
    const user = makeUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/goals/00000000-0000-4000-8000-000000000000/contributions',
      headers: authHeader(user.token),
      payload: { amount: 100 },
    });
    expect(res.statusCode).toBe(404);
  });

  it('exclui aporte manual (204)', async () => {
    const user = makeUser(app);
    const goal = await prisma.goal.create({
      data: { userId: user.userId, name: 'Reserva', type: 'savings', targetAmount: 1000 },
    });
    const contribution = await prisma.goalContribution.create({
      data: { userId: user.userId, goalId: goal.id, amount: 200 },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/goals/${goal.id}/contributions/${contribution.id}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(204);
    expect(await prisma.goalContribution.count({ where: { id: contribution.id } })).toBe(0);
  });
});

describe('Jornada: meta de progresso derivado refletindo transacoes reais', () => {
  it('calcula currentAmount de meta spending_limit a partir de despesas confirmadas da categoria', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const goal = await prisma.goal.create({
      data: {
        userId: user.userId,
        name: 'Limite de alimentacao',
        type: 'spending_limit',
        targetAmount: 500,
        categoryId: cats.parentId,
        startDate: new Date('2026-01-01'),
        targetDate: new Date('2026-12-31'),
      },
    });

    await prisma.transaction.createMany({
      data: [
        {
          userId: user.userId,
          description: 'Restaurante',
          amount: 200,
          type: 'expense',
          categoryId: cats.parentId,
          transactionDate: new Date('2026-05-10'),
          billingDate: new Date('2026-05-10'),
          status: 'confirmed',
        },
        {
          userId: user.userId,
          description: 'Pendente (nao deve contar)',
          amount: 9999,
          type: 'expense',
          categoryId: cats.parentId,
          transactionDate: new Date('2026-05-12'),
          billingDate: new Date('2026-05-12'),
          status: 'pending',
        },
        {
          userId: user.userId,
          description: 'Outra categoria (nao deve contar)',
          amount: 300,
          type: 'expense',
          categoryId: cats.outrosId,
          transactionDate: new Date('2026-05-13'),
          billingDate: new Date('2026-05-13'),
          status: 'confirmed',
        },
      ],
    });

    const res = await app.inject({
      method: 'GET',
      url: `/goals/${goal.id}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ currentAmount: 200, percentage: 40 });
  });
});

describe('Jornada: arquivar e reativar meta', () => {
  it('arquiva a meta e ela some da listagem padrao, mas aparece com includeArchived=true', async () => {
    const user = makeUser(app);
    // Reativar volta a meta para as ativas: confere goals_active no billing, como criar.
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');
    const goal = await prisma.goal.create({
      data: { userId: user.userId, name: 'Reserva', type: 'savings', targetAmount: 1000 },
    });

    const archive = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/archive`,
      headers: authHeader(user.token),
      payload: {},
    });
    expect(archive.statusCode).toBe(200);
    expect(archive.json().status).toBe('archived');

    const defaultList = await app.inject({
      method: 'GET',
      url: '/goals',
      headers: authHeader(user.token),
    });
    expect(defaultList.json()).toHaveLength(0);

    // O front sempre envia includeArchived=false explicito: tem que esconder as metas arquivadas.
    const explicitFalse = await app.inject({
      method: 'GET',
      url: '/goals?includeArchived=false',
      headers: authHeader(user.token),
    });
    expect(explicitFalse.json()).toHaveLength(0);

    const withArchived = await app.inject({
      method: 'GET',
      url: '/goals?includeArchived=true',
      headers: authHeader(user.token),
    });
    expect(withArchived.json()).toHaveLength(1);

    const unarchive = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/unarchive`,
      headers: authHeader(user.token),
      payload: {},
    });
    expect(unarchive.statusCode).toBe(200);
    expect(unarchive.json().status).toBe('active');
  });

  it('retorna 404 ao arquivar meta de outro usuario', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    const goal = await prisma.goal.create({
      data: { userId: owner.userId, name: 'Alheia', type: 'savings', targetAmount: 1000 },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/archive`,
      headers: authHeader(intruder.token),
      payload: {},
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('Jornada: excluir meta e seus aportes', () => {
  it('exclui meta e remove as contribuicoes em cascata', async () => {
    const user = makeUser(app);
    const goal = await prisma.goal.create({
      data: { userId: user.userId, name: 'Reserva', type: 'savings', targetAmount: 1000 },
    });
    await prisma.goalContribution.createMany({
      data: [
        { userId: user.userId, goalId: goal.id, amount: 100 },
        { userId: user.userId, goalId: goal.id, amount: 200 },
      ],
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/goals/${goal.id}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(204);
    expect(await prisma.goal.count({ where: { id: goal.id } })).toBe(0);
    expect(await prisma.goalContribution.count({ where: { goalId: goal.id } })).toBe(0);
  });

  it('retorna 404 ao excluir meta inexistente', async () => {
    const user = makeUser(app);
    const res = await app.inject({
      method: 'DELETE',
      url: '/goals/00000000-0000-4000-8000-000000000000',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('Jornada: alerta de meta atingida por e-mail', () => {
  async function countGoalReachedCalls(email: string) {
    const calls = await findNotificationRequests();
    return calls.filter(
      (c) => c.recipient === email && c.templateKey === 'goal-reached',
    );
  }

  it('notifica no aporte que atinge o alvo e nao repete em aportes seguintes', async () => {
    const user = makeUser(app);
    const email = `user-${user.userId.slice(0, 8)}@integration.test`;
    await stubAuthUserById(WIREMOCK_URL, {
      id: user.userId,
      email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const goal = await prisma.goal.create({
      data: { userId: user.userId, name: 'Reserva de emergencia', type: 'savings', targetAmount: 1000 },
    });

    const partial = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/contributions`,
      headers: authHeader(user.token),
      payload: { amount: 400 },
    });
    expect(partial.statusCode).toBe(201);
    expect(await countGoalReachedCalls(email)).toHaveLength(0);

    const final = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/contributions`,
      headers: authHeader(user.token),
      payload: { amount: 600 },
    });
    expect(final.statusCode).toBe(201);
    const callsAfterCompletion = await countGoalReachedCalls(email);
    expect(callsAfterCompletion).toHaveLength(1);
    expect(callsAfterCompletion[0]).toMatchObject({
      idempotencyKey: `goal-reached:${user.userId}:${goal.id}:EMAIL`,
    });

    const extra = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/contributions`,
      headers: authHeader(user.token),
      payload: { amount: 50 },
    });
    expect(extra.statusCode).toBe(201);
    expect(await countGoalReachedCalls(email)).toHaveLength(1);
  });

  it('notifica ao concluir a meta manualmente via /complete', async () => {
    const user = makeUser(app);
    const email = `user-${user.userId.slice(0, 8)}@integration.test`;
    await stubAuthUserById(WIREMOCK_URL, {
      id: user.userId,
      email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const goal = await prisma.goal.create({
      data: { userId: user.userId, name: 'Viagem', type: 'savings', targetAmount: 2000 },
    });

    const complete = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/complete`,
      headers: authHeader(user.token),
      payload: {},
    });
    expect(complete.statusCode).toBe(200);
    expect(await countGoalReachedCalls(email)).toHaveLength(1);

    const completeAgain = await app.inject({
      method: 'POST',
      url: `/goals/${goal.id}/complete`,
      headers: authHeader(user.token),
      payload: {},
    });
    expect(completeAgain.statusCode).toBe(200);
    expect(await countGoalReachedCalls(email)).toHaveLength(1);
  });
});
