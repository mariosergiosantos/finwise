import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { internalServiceHeader } from './helpers/auth';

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

describe('Jornada admin: ciclo de vida de planos', () => {
  it('cria, lista, obtém, atualiza e (in)ativa um plano', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/internal/admin/plans',
      headers: internalServiceHeader('admin-service'),
      payload: { name: 'Pro', type: 'PRO', price: 19.9, description: 'Plano pago' },
    });
    expect(create.statusCode).toBe(201);
    const plan = create.json();
    expect(plan).toMatchObject({ name: 'Pro', type: 'PRO', price: 19.9, isActive: true });

    const list = await app.inject({
      method: 'GET',
      url: '/internal/admin/plans',
      headers: internalServiceHeader('admin-service'),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);

    const getOne = await app.inject({
      method: 'GET',
      url: `/internal/admin/plans/${plan.id}`,
      headers: internalServiceHeader('admin-service'),
    });
    expect(getOne.statusCode).toBe(200);
    expect(getOne.json().id).toBe(plan.id);

    const update = await app.inject({
      method: 'PUT',
      url: `/internal/admin/plans/${plan.id}`,
      headers: internalServiceHeader('admin-service'),
      payload: { name: 'Pro Plus', price: 24.9 },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json()).toMatchObject({ name: 'Pro Plus', price: 24.9 });

    const status = await app.inject({
      method: 'PATCH',
      url: `/internal/admin/plans/${plan.id}/status`,
      headers: internalServiceHeader('admin-service'),
      payload: { isActive: false },
    });
    expect(status.statusCode).toBe(200);
    expect(status.json().isActive).toBe(false);

    const inDb = await prisma.plan.findUnique({ where: { id: plan.id } });
    expect(inDb?.isActive).toBe(false);
    expect(Number(inDb?.price)).toBe(24.9);
  });

  it('substitui as features de um plano de forma atômica (replace)', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/internal/admin/plans',
      headers: internalServiceHeader('admin-service'),
      payload: { name: 'Free', type: 'FREE', price: 0 },
    });
    const plan = create.json();

    // `resetIntegrationDatabase` não limpa a tabela `feature` (catálogo global, não
    // pertence a um tenant/plano), então usamos upsert para o teste ser idempotente
    // entre execuções sucessivas da suíte.
    const featureA = await prisma.feature.upsert({
      where: { key: 'transactions_per_month' },
      update: {},
      create: { key: 'transactions_per_month', label: 'Transações por mês', type: 'LIMIT' },
    });
    const featureB = await prisma.feature.upsert({
      where: { key: 'budgets_active' },
      update: {},
      create: { key: 'budgets_active', label: 'Orçamentos ativos', type: 'LIMIT' },
    });

    const replace = await app.inject({
      method: 'PUT',
      url: `/internal/admin/plans/${plan.id}/features`,
      headers: internalServiceHeader('admin-service'),
      payload: {
        features: [
          { featureId: featureA.id, limit: 50 },
          { featureId: featureB.id, limit: 3 },
        ],
      },
    });
    expect(replace.statusCode).toBe(200);
    expect(replace.json().features).toHaveLength(2);

    // Replace novamente com um conjunto diferente: deve sobrescrever, não acumular.
    const replace2 = await app.inject({
      method: 'PUT',
      url: `/internal/admin/plans/${plan.id}/features`,
      headers: internalServiceHeader('admin-service'),
      payload: { features: [{ featureId: featureA.id, limit: 100 }] },
    });
    expect(replace2.statusCode).toBe(200);
    expect(replace2.json().features).toHaveLength(1);

    const dbFeatures = await prisma.planFeature.findMany({ where: { planId: plan.id } });
    expect(dbFeatures).toHaveLength(1);
    expect(dbFeatures[0].limit).toBe(100);
  });

  it('retorna 404 ao obter plano inexistente', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/internal/admin/plans/${randomUUID()}`,
      headers: internalServiceHeader('admin-service'),
    });
    expect(res.statusCode).toBe(404);
  });

  it('rejeita acesso sem service token (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/internal/admin/plans' });
    expect(res.statusCode).toBe(401);
  });

  it('rejeita chamada de servico nao autorizado (403) mesmo com JWT interno valido', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/internal/admin/plans',
      headers: internalServiceHeader('ai-service'),
    });
    expect(res.statusCode).toBe(403);
  });
});
