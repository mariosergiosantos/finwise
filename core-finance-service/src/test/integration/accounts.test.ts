import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, createInstitution, makeUser, seedSystemCategories } from './helpers/auth';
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

describe('Jornada: criar e listar contas', () => {
  it('cria conta zerada (ignora saldo inicial enviado) e lista', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const institutionId = await createInstitution(app, user.token);

    const created = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name: 'Nubank', type: 'checking', institutionId, initialBalance: 150.5 },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ name: 'Nubank', type: 'checking', institutionId, initialBalance: 0 });

    const list = await app.inject({
      method: 'GET',
      url: '/accounts',
      headers: authHeader(user.token),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);
    expect(list.json()[0]).toMatchObject({ name: 'Nubank' });
  });

  it('exige a instituicao ao criar conta', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    for (const payload of [{ name: 'Sem banco', type: 'checking' }, { name: 'Banco nulo', institutionId: null }]) {
      const res = await app.inject({ method: 'POST', url: '/accounts', headers: authHeader(user.token), payload });
      expect(res.statusCode).toBe(400);
    }
    expect(await prisma.account.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('bloqueia criacao com 402 ao atingir o limite de accounts_active do plano FREE', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ accounts: 1 }), 'FREE');
    const institutionId = await createInstitution(app, user.token);

    const first = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name: 'Nubank', type: 'checking', institutionId },
    });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name: 'Itau', type: 'checking', institutionId },
    });
    expect(second.statusCode).toBe(402);
    expect(second.json()).toMatchObject({ featureKey: 'accounts_active', limit: 1, current: 1 });
    expect(await prisma.account.count({ where: { userId: user.userId } })).toBe(1);
  });

  it('exige autenticacao (401 sem token)', async () => {
    const res = await app.inject({ method: 'GET', url: '/accounts' });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: atualizar, arquivar e reativar conta', () => {
  it('atualiza nome e tipo da conta', async () => {
    const user = makeUser(app);
    const created = await prisma.account.create({
      data: { userId: user.userId, name: 'Conta original', type: 'checking' },
    });

    const res = await app.inject({
      method: 'PUT',
      url: `/accounts/${created.id}`,
      headers: authHeader(user.token),
      payload: { name: 'Conta renomeada', type: 'savings' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: 'Conta renomeada', type: 'savings' });
  });

  it('retorna 404 ao atualizar conta de outro usuario', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    const created = await prisma.account.create({
      data: { userId: owner.userId, name: 'Alheia', type: 'checking' },
    });

    const res = await app.inject({
      method: 'PUT',
      url: `/accounts/${created.id}`,
      headers: authHeader(intruder.token),
      payload: { name: 'Hack' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('arquiva a conta e ela some da listagem padrao, mas aparece com includeArchived=true', async () => {
    const user = makeUser(app);
    const created = await prisma.account.create({
      data: { userId: user.userId, name: 'Nubank', type: 'checking' },
    });

    const archive = await app.inject({
      method: 'POST',
      url: `/accounts/${created.id}/archive`,
      headers: authHeader(user.token),
      payload: {},
    });
    expect(archive.statusCode).toBe(200);
    expect(archive.json().archivedAt).not.toBeNull();

    const defaultList = await app.inject({
      method: 'GET',
      url: '/accounts',
      headers: authHeader(user.token),
    });
    expect(defaultList.json()).toHaveLength(0);

    // O front sempre envia includeArchived=false explicito: tem que esconder as contas arquivadas.
    const explicitFalse = await app.inject({
      method: 'GET',
      url: '/accounts?includeArchived=false',
      headers: authHeader(user.token),
    });
    expect(explicitFalse.json()).toHaveLength(0);

    const withArchived = await app.inject({
      method: 'GET',
      url: '/accounts?includeArchived=true',
      headers: authHeader(user.token),
    });
    expect(withArchived.json()).toHaveLength(1);

    const unarchive = await app.inject({
      method: 'POST',
      url: `/accounts/${created.id}/unarchive`,
      headers: authHeader(user.token),
      payload: {},
    });
    expect(unarchive.statusCode).toBe(200);
    expect(unarchive.json().archivedAt).toBeNull();
  });
});

describe('Jornada: excluir conta', () => {
  it('exclui conta sem transacoes vinculadas (204)', async () => {
    const user = makeUser(app);
    const created = await prisma.account.create({
      data: { userId: user.userId, name: 'Sem uso', type: 'checking' },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/accounts/${created.id}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(204);
    expect(await prisma.account.count({ where: { id: created.id } })).toBe(0);
  });

  it('retorna 409 ao excluir conta com transacao vinculada, e nao apaga nada', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Com transacao', type: 'checking' },
    });
    await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'Compra',
        amount: 50,
        type: 'expense',
        categoryId: cats.parentId,
        accountId: account.id,
        transactionDate: new Date('2026-05-10'),
        billingDate: new Date('2026-05-10'),
        status: 'confirmed',
      },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/accounts/${account.id}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(409);
    expect(await prisma.account.count({ where: { id: account.id } })).toBe(1);
  });

  it('retorna 404 ao excluir conta inexistente', async () => {
    const user = makeUser(app);
    const res = await app.inject({
      method: 'DELETE',
      url: '/accounts/00000000-0000-4000-8000-000000000000',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('Jornada: cartao de credito fora do saldo de contas', () => {
  it('separa saldo e divida do cartao, com limite, ultima fatura e fatura em aberto estimada', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await prisma.account.create({
      data: { userId: user.userId, name: 'Corrente', type: 'checking', initialBalance: 1000 },
    });
    const card = await prisma.account.create({
      data: {
        userId: user.userId,
        name: 'Black',
        type: 'credit_card',
        source: 'open_finance',
        providerBalance: 2500,
        creditLimit: 10000,
        availableCreditLimit: 7500,
      },
    });
    await prisma.creditCardBill.create({
      data: { userId: user.userId, accountId: card.id, externalId: 'bill-nov', dueDate: new Date('2026-11-03'), totalAmount: 1800 },
    });
    const base = { userId: user.userId, accountId: card.id, categoryId: cats.parentId, transactionDate: new Date('2026-11-20') };
    await prisma.transaction.createMany({
      data: [
        // ciclo aberto (dezembro): compra pendente conta; o pagamento disfarcado nao abate
        { ...base, description: 'Mercado', amount: 600, type: 'expense', status: 'pending', billingDate: new Date('2026-12-01') },
        { ...base, description: 'PAGAMENTO COM SALDO', amount: 1800, type: 'income', status: 'pending', billingDate: new Date('2026-12-01') },
        { ...base, description: 'Estorno loja', amount: 100, type: 'income', status: 'pending', billingDate: new Date('2026-12-01') },
        // parcela futura: fora da fatura em aberto
        { ...base, description: 'TV 2/10', amount: 300, type: 'expense', status: 'pending', billingDate: new Date('2027-01-01') },
      ],
    });

    const res = await app.inject({ method: 'GET', url: '/accounts/summary', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.totalBalance).toBe(1000);
    expect(body.creditCardDebt).toBe(2500);
    expect(body.creditCards).toEqual([
      {
        accountId: card.id,
        connected: true,
        creditLimit: 10000,
        availableCreditLimit: 7500,
        usedLimit: 2500,
        outstanding: 2500,
        lastClosedBill: { dueDate: '2026-11-03', totalAmount: 1800 },
        openBill: { month: '2026-12', estimatedAmount: 500, partial: true },
      },
    ]);
  });

  it('nao mostra cartao de outro usuario', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    await prisma.account.create({
      data: { userId: owner.userId, name: 'Black', type: 'credit_card', source: 'open_finance', providerBalance: 900 },
    });

    const res = await app.inject({ method: 'GET', url: '/accounts/summary', headers: authHeader(intruder.token) });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ creditCardDebt: 0, creditCards: [] });
  });
});

describe('Jornada: saldo consolidado (summary)', () => {
  it('calcula saldo somando initialBalance e transacoes confirmadas, ignorando pendentes', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Nubank', type: 'checking', initialBalance: 100 },
    });

    await prisma.transaction.createMany({
      data: [
        {
          userId: user.userId,
          description: 'Salario',
          amount: 500,
          type: 'income',
          categoryId: cats.parentId,
          accountId: account.id,
          transactionDate: new Date('2026-05-01'),
          billingDate: new Date('2026-05-01'),
          status: 'confirmed',
        },
        {
          userId: user.userId,
          description: 'Mercado',
          amount: 150,
          type: 'expense',
          categoryId: cats.parentId,
          accountId: account.id,
          transactionDate: new Date('2026-05-05'),
          billingDate: new Date('2026-05-05'),
          status: 'confirmed',
        },
        {
          userId: user.userId,
          description: 'Pendente (nao deve contar)',
          amount: 9999,
          type: 'expense',
          categoryId: cats.parentId,
          accountId: account.id,
          transactionDate: new Date('2026-05-06'),
          billingDate: new Date('2026-05-06'),
          status: 'pending',
        },
      ],
    });

    const res = await app.inject({
      method: 'GET',
      url: '/accounts/summary',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().totalBalance).toBe(450);
    expect(res.json().accounts).toHaveLength(1);
    expect(res.json().accounts[0]).toMatchObject({ id: account.id, balance: 450 });
  });

  it('nao inclui contas arquivadas no summary', async () => {
    const user = makeUser(app);
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Arquivada', type: 'checking', initialBalance: 300, archivedAt: new Date() },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/accounts/summary',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ totalBalance: 0, creditCardDebt: 0, creditCards: [], accounts: [] });
    expect(account.archivedAt).not.toBeNull();
  });
});
