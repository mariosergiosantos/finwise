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

async function createInvestmentAccount(token: string, institutionId: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/accounts',
    headers: authHeader(token),
    payload: { name: 'Corretora', type: 'investment', institutionId },
  });
  expect(res.statusCode).toBe(201);
  return res.json().id as string;
}

describe('Jornada: autenticacao de investimentos', () => {
  it('rejeita acesso sem token (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/investments' });
    expect(res.statusCode).toBe(401);
  });

  it('rejeita token invalido (401)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/investments',
      headers: { authorization: 'Bearer not-a-real-token' },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: CRUD de investimento', () => {
  it('cria, busca, lista, atualiza e exclui um investimento', async () => {
    const user = await makeProUser();

    const created = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: {
        name: 'Tesouro Selic 2029',
        type: 'fixed_income',
        institution: 'Banco do Brasil',
        amount: 1000,
        current_value: 1050,
        start_date: '2026-01-10',
        rate: 11.5,
        rate_type: 'posfixado',
      },
    });
    expect(created.statusCode).toBe(201);
    const body = created.json();
    expect(body).toMatchObject({
      name: 'Tesouro Selic 2029',
      type: 'fixed_income',
      amount: 1000,
      currentValue: 1050,
      status: 'active',
    });
    const id = body.id;

    // Persistido no banco e escopado ao usuario.
    const row = await prisma.investment.findUnique({ where: { id } });
    expect(row?.userId).toBe(user.userId);

    const fetched = await app.inject({
      method: 'GET',
      url: `/investments/${id}`,
      headers: authHeader(user.token),
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().id).toBe(id);

    const listed = await app.inject({
      method: 'GET',
      url: '/investments',
      headers: authHeader(user.token),
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().meta.total).toBe(1);
    expect(listed.json().data).toHaveLength(1);

    const updated = await app.inject({
      method: 'PUT',
      url: `/investments/${id}`,
      headers: authHeader(user.token),
      payload: { current_value: 1100, status: 'redeemed' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ currentValue: 1100, status: 'redeemed' });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/investments/${id}`,
      headers: authHeader(user.token),
    });
    expect(deleted.statusCode).toBe(204);
    expect(await prisma.investment.count({ where: { id } })).toBe(0);
  });

  it('aplica default type fixed_income e current_value = amount quando omitidos', async () => {
    const user = await makeProUser();
    const created = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'Poupanca', amount: 500 },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      type: 'fixed_income',
      amount: 500,
      currentValue: 500,
    });
  });

  it('rejeita corpo invalido (amount negativo) com 400', async () => {
    const user = await makeProUser();
    const res = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'X', amount: -10 },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('Jornada: isolamento por usuario e 404', () => {
  it('nao expoe investimento de outro usuario (404)', async () => {
    const owner = await makeProUser();
    const other = await makeProUser();

    const created = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(owner.token),
      payload: { name: 'Cripto', type: 'crypto', amount: 200 },
    });
    const id = created.json().id;

    const res = await app.inject({
      method: 'GET',
      url: `/investments/${id}`,
      headers: authHeader(other.token),
    });
    expect(res.statusCode).toBe(404);

    const upd = await app.inject({
      method: 'PUT',
      url: `/investments/${id}`,
      headers: authHeader(other.token),
      payload: { amount: 999 },
    });
    expect(upd.statusCode).toBe(404);

    const del = await app.inject({
      method: 'DELETE',
      url: `/investments/${id}`,
      headers: authHeader(other.token),
    });
    expect(del.statusCode).toBe(404);
  });

  it('retorna 404 para id inexistente', async () => {
    const user = await makeProUser();
    const res = await app.inject({
      method: 'GET',
      url: '/investments/00000000-0000-0000-0000-000000000000',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('Jornada: filtros de listagem e resumo', () => {
  it('filtra por type e status', async () => {
    const user = await makeProUser();
    await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'RF', type: 'fixed_income', amount: 100, status: 'active' },
    });
    await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'Acoes', type: 'variable_income', amount: 300, status: 'redeemed' },
    });

    const byType = await app.inject({
      method: 'GET',
      url: '/investments?type=variable_income&includeRedeemed=true',
      headers: authHeader(user.token),
    });
    expect(byType.json().meta.total).toBe(1);
    expect(byType.json().data[0].name).toBe('Acoes');

    const byStatus = await app.inject({
      method: 'GET',
      url: '/investments?status=active',
      headers: authHeader(user.token),
    });
    expect(byStatus.json().meta.total).toBe(1);
    expect(byStatus.json().data[0].name).toBe('RF');
  });

  it('agrega resumo apenas de investimentos ativos', async () => {
    const user = await makeProUser();
    await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: {
        name: 'A',
        type: 'fixed_income',
        institution: 'XP',
        amount: 1000,
        current_value: 1200,
        status: 'active',
      },
    });
    await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'B', amount: 5000, status: 'redeemed' },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/investments/summary',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    const summary = res.json();
    expect(summary.count).toBe(1);
    expect(summary.totalInvested).toBe(1000);
    expect(summary.totalCurrentValue).toBe(1200);
    expect(summary.totalReturns).toBe(200);
    expect(summary.returnPercentage).toBe(20);
    expect(summary.byInstitution.XP).toEqual({ invested: 1000, current: 1200 });
    expect(summary.byType.fixed_income).toEqual({ invested: 1000, current: 1200 });
  });
});

describe('Jornada: gate de patrimônio', () => {
  it('responde 402 para quem não tem a feature wealth_management (plano Free)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');

    const res = await app.inject({ method: 'GET', url: '/investments', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'wealth_management' });
  });
});

describe('Jornada: vínculo com conta e instituição (FKs reais)', () => {
  it('grava o vínculo e solta (SET NULL) quando a conta é excluída', async () => {
    const user = await makeProUser();
    const institutionId = await createInstitution(app, user.token);
    const accountId = await createInvestmentAccount(user.token, institutionId);

    const created = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(user.token),
      payload: { name: 'CDB', amount: 1000, institution: 'Banco Teste', institution_id: institutionId, account_id: accountId },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ account_id: accountId, institution_id: institutionId });

    await prisma.account.delete({ where: { id: accountId } });

    const row = await prisma.investment.findUnique({ where: { id: created.json().id } });
    expect(row?.accountId).toBeNull();
    expect(row?.institutionId).toBe(institutionId);
  });

  it('recusa conta de outro usuário (400) e não grava', async () => {
    const owner = await makeProUser();
    const intruder = await makeProUser();
    const accountId = await createInvestmentAccount(owner.token, await createInstitution(app, owner.token));

    const res = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(intruder.token),
      payload: { name: 'CDB', amount: 1000, account_id: accountId },
    });

    expect(res.statusCode).toBe(400);
    expect(await prisma.investment.count()).toBe(0);
  });

  it('recusa instituição de outro usuário (400), no create e no update', async () => {
    const owner = await makeProUser();
    const intruder = await makeProUser();
    const institutionId = await createInstitution(app, owner.token);

    const create = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(intruder.token),
      payload: { name: 'CDB', amount: 1000, institution_id: institutionId },
    });
    expect(create.statusCode).toBe(400);

    const mine = await app.inject({
      method: 'POST',
      url: '/investments',
      headers: authHeader(intruder.token),
      payload: { name: 'Meu CDB', amount: 1000 },
    });
    const update = await app.inject({
      method: 'PUT',
      url: `/investments/${mine.json().id}`,
      headers: authHeader(intruder.token),
      payload: { institution_id: institutionId },
    });
    expect(update.statusCode).toBe(400);
  });
});
