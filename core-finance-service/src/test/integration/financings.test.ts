import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, createInstitution, makeUser } from './helpers/auth';
import { freeFeatures, proFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';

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

async function makeProUser() {
  const user = makeUser(app);
  await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
  return user;
}

function financingPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Financiamento Apartamento',
    type: 'real_estate',
    institution: 'Caixa',
    total_amount: 300000,
    outstanding_amount: 300000,
    monthly_payment: 2500,
    interest_rate: 9.5,
    installments_total: 120,
    installments_paid: 0,
    start_date: '2026-01-01',
    ...overrides,
  };
}

describe('Jornada: autenticacao de financiamentos', () => {
  it('rejeita acesso sem token (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/financings' });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: CRUD de financiamento', () => {
  it('cria, busca, lista, atualiza e exclui', async () => {
    const user = await makeProUser();

    const created = await app.inject({
      method: 'POST',
      url: '/financings',
      headers: authHeader(user.token),
      payload: financingPayload(),
    });
    expect(created.statusCode).toBe(201);
    const body = created.json();
    expect(body).toMatchObject({
      name: 'Financiamento Apartamento',
      type: 'real_estate',
      totalAmount: 300000,
      outstandingAmount: 300000,
      installmentsTotal: 120,
      installmentsPaid: 0,
      status: 'active',
    });
    const id = body.id;

    const row = await prisma.financing.findUnique({ where: { id } });
    expect(row?.userId).toBe(user.userId);

    const fetched = await app.inject({
      method: 'GET',
      url: `/financings/${id}`,
      headers: authHeader(user.token),
    });
    expect(fetched.statusCode).toBe(200);

    const listed = await app.inject({
      method: 'GET',
      url: '/financings',
      headers: authHeader(user.token),
    });
    expect(listed.json().meta.total).toBe(1);

    const updated = await app.inject({
      method: 'PUT',
      url: `/financings/${id}`,
      headers: authHeader(user.token),
      payload: { monthly_payment: 2600, status: 'cancelled' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ monthlyPayment: 2600, status: 'cancelled' });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/financings/${id}`,
      headers: authHeader(user.token),
    });
    expect(deleted.statusCode).toBe(204);
    expect(await prisma.financing.count({ where: { id } })).toBe(0);
  });

  it('rejeita corpo invalido (total_amount ausente) com 400', async () => {
    const user = await makeProUser();
    const res = await app.inject({
      method: 'POST',
      url: '/financings',
      headers: authHeader(user.token),
      payload: { name: 'X', type: 'vehicle', monthly_payment: 100, installments_total: 12, start_date: '2026-01-01' },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('Jornada: atualizar saldo devedor', () => {
  async function criar(user: { token: string }, overrides: Record<string, unknown> = {}) {
    const created = await app.inject({
      method: 'POST',
      url: '/financings',
      headers: authHeader(user.token),
      payload: financingPayload({ total_amount: 10000, outstanding_amount: 10000, monthly_payment: 1000, installments_total: 10, ...overrides }),
    });
    return created.json().id as string;
  }

  it('atualiza o saldo devedor e as parcelas pagas', async () => {
    const user = await makeProUser();
    const id = await criar(user);

    const res = await app.inject({
      method: 'POST',
      url: `/financings/${id}/balance`,
      headers: authHeader(user.token),
      payload: { outstanding_amount: 8200.5, installments_paid: 2 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ outstandingAmount: 8200.5, installmentsPaid: 2, status: 'active', source: 'manual' });
  });

  it('saldo zero quita e saldo acima de zero reabre', async () => {
    const user = await makeProUser();
    const id = await criar(user);

    const quitado = await app.inject({
      method: 'POST',
      url: `/financings/${id}/balance`,
      headers: authHeader(user.token),
      payload: { outstanding_amount: 0 },
    });
    expect(quitado.json()).toMatchObject({ outstandingAmount: 0, status: 'paid_off' });

    const reaberto = await app.inject({
      method: 'POST',
      url: `/financings/${id}/balance`,
      headers: authHeader(user.token),
      payload: { outstanding_amount: 300 },
    });
    expect(reaberto.json()).toMatchObject({ outstandingAmount: 300, status: 'active' });
  });

  it('recusa parcelas pagas acima do total (400) e saldo negativo (400)', async () => {
    const user = await makeProUser();
    const id = await criar(user);

    const acima = await app.inject({
      method: 'POST',
      url: `/financings/${id}/balance`,
      headers: authHeader(user.token),
      payload: { outstanding_amount: 500, installments_paid: 11 },
    });
    expect(acima.statusCode).toBe(400);

    const negativo = await app.inject({
      method: 'POST',
      url: `/financings/${id}/balance`,
      headers: authHeader(user.token),
      payload: { outstanding_amount: -1 },
    });
    expect(negativo.statusCode).toBe(400);
  });

  it('financiamento conectado ao banco responde 409 e nao muda', async () => {
    const user = await makeProUser();
    const id = await criar(user);
    await prisma.financing.update({ where: { id }, data: { source: 'open_finance' } });

    const res = await app.inject({
      method: 'POST',
      url: `/financings/${id}/balance`,
      headers: authHeader(user.token),
      payload: { outstanding_amount: 1 },
    });
    expect(res.statusCode).toBe(409);
    expect((await prisma.financing.findUniqueOrThrow({ where: { id } })).outstandingAmount.toString()).toBe('10000');
  });

  it('retorna 404 para financiamento de outro usuario', async () => {
    const owner = await makeProUser();
    const other = await makeProUser();
    const id = await criar(owner);

    const res = await app.inject({
      method: 'POST',
      url: `/financings/${id}/balance`,
      headers: authHeader(other.token),
      payload: { outstanding_amount: 1 },
    });
    expect(res.statusCode).toBe(404);
  });

  it('a rota antiga de pagar parcela nao existe mais (404)', async () => {
    const user = await makeProUser();
    const id = await criar(user);

    const res = await app.inject({ method: 'POST', url: `/financings/${id}/pay`, headers: authHeader(user.token) });
    expect(res.statusCode).toBe(404);
  });
});

describe('Jornada: filtros e resumo de financiamentos', () => {
  it('filtra por status e agrega resumo de ativos', async () => {
    const user = await makeProUser();
    await app.inject({
      method: 'POST',
      url: '/financings',
      headers: authHeader(user.token),
      payload: financingPayload({
        type: 'real_estate',
        total_amount: 300000,
        outstanding_amount: 250000,
        monthly_payment: 2500,
        installments_total: 120,
        installments_paid: 20,
        status: 'active',
      }),
    });
    await app.inject({
      method: 'POST',
      url: '/financings',
      headers: authHeader(user.token),
      payload: financingPayload({
        name: 'Carro',
        type: 'vehicle',
        total_amount: 50000,
        monthly_payment: 1000,
        installments_total: 50,
        status: 'cancelled',
      }),
    });

    const active = await app.inject({
      method: 'GET',
      url: '/financings?status=active',
      headers: authHeader(user.token),
    });
    expect(active.json().meta.total).toBe(1);

    const res = await app.inject({
      method: 'GET',
      url: '/financings/summary',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    const summary = res.json();
    expect(summary.count).toBe(1);
    expect(summary.totalDebt).toBe(250000);
    expect(summary.totalOriginalAmount).toBe(300000);
    expect(summary.totalPaid).toBe(50000);
    expect(summary.totalMonthlyPayment).toBe(2500);
    expect(summary.totalInstallmentsRemaining).toBe(100);
    expect(summary.byType.real_estate).toEqual({
      total: 300000,
      outstanding: 250000,
      monthly: 2500,
    });
  });
});

describe('Jornada: gate de patrimônio', () => {
  it('responde 402 para quem não tem a feature wealth_management (plano Free)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');

    const res = await app.inject({ method: 'GET', url: '/financings', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'wealth_management' });
  });
});

describe('Jornada: vínculo com instituição (FK real)', () => {
  it('grava o vínculo e solta (SET NULL) quando a instituição é excluída', async () => {
    const user = await makeProUser();
    const institutionId = await createInstitution(app, user.token);

    const created = await app.inject({
      method: 'POST',
      url: '/financings',
      headers: authHeader(user.token),
      payload: financingPayload({ institution: 'Banco Teste', institution_id: institutionId }),
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ institution_id: institutionId });

    await prisma.institution.delete({ where: { id: institutionId } });

    const row = await prisma.financing.findUnique({ where: { id: created.json().id } });
    expect(row?.institutionId).toBeNull();
    expect(row?.institution).toBe('Banco Teste');
  });

  it('recusa instituição de outro usuário (400), no create e no update', async () => {
    const owner = await makeProUser();
    const intruder = await makeProUser();
    const institutionId = await createInstitution(app, owner.token);

    const create = await app.inject({
      method: 'POST',
      url: '/financings',
      headers: authHeader(intruder.token),
      payload: financingPayload({ institution_id: institutionId }),
    });
    expect(create.statusCode).toBe(400);
    expect(await prisma.financing.count()).toBe(0);

    const mine = await app.inject({
      method: 'POST',
      url: '/financings',
      headers: authHeader(intruder.token),
      payload: financingPayload(),
    });
    const update = await app.inject({
      method: 'PUT',
      url: `/financings/${mine.json().id}`,
      headers: authHeader(intruder.token),
      payload: { institution_id: institutionId },
    });
    expect(update.statusCode).toBe(400);
  });
});
