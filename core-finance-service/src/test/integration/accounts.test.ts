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

  it('desarquivar com o limite de accounts_active cheio devolve 402 (BIL-05)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ accounts: 1 }), 'FREE');
    const institutionId = await createInstitution(app, user.token);

    const archivedAccount = await prisma.account.create({
      data: { userId: user.userId, name: 'Antiga', type: 'checking', institutionId, archivedAt: new Date() },
    });
    const active = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name: 'Nubank', type: 'checking', institutionId },
    });
    expect(active.statusCode).toBe(201);

    const res = await app.inject({
      method: 'POST',
      url: `/accounts/${archivedAccount.id}/unarchive`,
      headers: authHeader(user.token),
      payload: {},
    });

    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'accounts_active', limit: 1, current: 1 });
    expect((await prisma.account.findUniqueOrThrow({ where: { id: archivedAccount.id } })).archivedAt).not.toBeNull();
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
    // Reativar volta a conta para as ativas: confere accounts_active no billing, como criar.
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');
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

describe('Jornada: ajuste de saldo', () => {
  const accountBalance = async (token: string, accountId: string) => {
    const res = await app.inject({ method: 'GET', url: '/accounts/summary', headers: authHeader(token) });
    expect(res.statusCode).toBe(200);
    return res.json().accounts.find((a: { id: string }) => a.id === accountId)?.balance;
  };

  it('saldo informado no cadastro vira um ajuste fora dos totais e o saldo da conta bate', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const institutionId = await createInstitution(app, user.token);

    const created = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name: 'Itau', type: 'checking', institutionId, openingBalance: 1500.5 },
    });
    expect(created.statusCode).toBe(201);
    // A conta continua nascendo zerada: o saldo vem da transacao de ajuste.
    expect(created.json()).toMatchObject({ initialBalance: 0 });
    expect(await accountBalance(user.token, created.json().id)).toBe(1500.5);

    const list = await app.inject({ method: 'GET', url: '/transactions', headers: authHeader(user.token) });
    expect(list.json().data).toHaveLength(1);
    expect(list.json().data[0]).toMatchObject({
      description: 'Ajuste de saldo',
      type: 'income',
      excludedFromTotals: true,
    });

    // Nao e receita: nao aparece em Entradas.
    const summary = await app.inject({ method: 'GET', url: '/transactions/summary', headers: authHeader(user.token) });
    expect(summary.json()).toMatchObject({ totalIncome: 0, totalExpenses: 0 });
  });

  it('Ajustar saldo lanca so a diferenca, para cima e para baixo, e nao repete quando ja confere', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const institutionId = await createInstitution(app, user.token);
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Nubank', type: 'checking', institutionId },
    });
    const adjust = (balance: number) =>
      app.inject({
        method: 'POST',
        url: `/accounts/${account.id}/adjust-balance`,
        headers: authHeader(user.token),
        payload: { balance },
      });

    const up = await adjust(100);
    expect(up.statusCode).toBe(200);
    expect(up.json()).toMatchObject({ adjusted: true, balance: 100 });
    expect(await accountBalance(user.token, account.id)).toBe(100);

    const down = await adjust(40);
    expect(down.json()).toMatchObject({ adjusted: true, balance: 40 });
    expect(await accountBalance(user.token, account.id)).toBe(40);

    const same = await adjust(40);
    expect(same.json()).toMatchObject({ adjusted: false, balance: 40, transactionId: null });
    expect(await prisma.transaction.count({ where: { accountId: account.id } })).toBe(2);
  });

  it('o ajuste de saldo nao consome a cota de transacoes do plano gratuito, mas as comuns continuam contando', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures());
    const institutionId = await createInstitution(app, user.token);
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Nubank', type: 'checking', institutionId },
    });
    // Uma transacao comum (motivo de exclusao NULL): a contagem tem que continuar enxergando-a.
    await prisma.transaction.create({
      data: {
        userId: user.userId,
        accountId: account.id,
        type: 'expense',
        amount: 10,
        description: 'Padaria',
        transactionDate: new Date(),
        billingDate: new Date(),
      },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/accounts/${account.id}/adjust-balance`,
      headers: authHeader(user.token),
      payload: { balance: 100 },
    });
    expect(res.statusCode).toBe(200);

    const usage = await app.inject({ method: 'GET', url: '/usage', headers: authHeader(user.token) });
    expect(usage.statusCode).toBe(200);
    // 1 (a padaria): o ajuste ficou de fora e a transacao sem motivo de exclusao (NULL) nao.
    expect(usage.json().transactionsThisMonth).toBe(1);
  });

  it('recusa saldo em cartao de credito, no cadastro (400) e no ajuste (409)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const institutionId = await createInstitution(app, user.token);

    const creating = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name: 'Cartao', type: 'credit_card', institutionId, openingBalance: 100 },
    });
    expect(creating.statusCode).toBe(400);

    const card = await prisma.account.create({
      data: { userId: user.userId, name: 'Cartao', type: 'credit_card', institutionId },
    });
    const adjusting = await app.inject({
      method: 'POST',
      url: `/accounts/${card.id}/adjust-balance`,
      headers: authHeader(user.token),
      payload: { balance: 100 },
    });
    expect(adjusting.statusCode).toBe(409);
  });

  it('retorna 404 ao ajustar a conta de outro usuario e nao cria nada', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, owner.userId, proFeatures());
    const institutionId = await createInstitution(app, owner.token);
    const account = await prisma.account.create({
      data: { userId: owner.userId, name: 'Nubank', type: 'checking', institutionId },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/accounts/${account.id}/adjust-balance`,
      headers: authHeader(intruder.token),
      payload: { balance: 999 },
    });

    expect(res.statusCode).toBe(404);
    expect(await prisma.transaction.count({ where: { accountId: account.id } })).toBe(0);
  });
});

describe('Jornada: informar o ciclo do cartão recalcula o mês da fatura do histórico', () => {
  const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

  async function seed(source: 'manual' | 'open_finance') {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const card = await prisma.account.create({ data: { userId: user.userId, name: 'Cartão', type: 'credit_card', source } });
    const other = await prisma.account.create({ data: { userId: user.userId, name: 'Outro', type: 'credit_card' } });
    const stranger = makeUser(app);
    const theirs = await prisma.account.create({ data: { userId: stranger.userId, name: 'Alheio', type: 'credit_card' } });

    const add = (description: string, over: Record<string, unknown> = {}) =>
      prisma.transaction.create({
        data: {
          userId: user.userId, accountId: card.id, description, amount: 10, type: 'expense',
          transactionDate: new Date('2026-11-29'), billingDate: new Date('2026-11-29'), ...over,
        },
      });
    await add('compra');
    await add('importada', { billingDate: new Date('2027-03-01'), source: 'manual' });
    await add('do banco', { billingDate: new Date('2027-01-01'), source: 'open_finance', externalId: `ext-${card.id}` });
    await add('outro cartão', { accountId: other.id });
    await add('outra pessoa', { accountId: theirs.id, userId: stranger.userId });

    const save = async (payload: Record<string, unknown>) => {
      const res = await app.inject({ method: 'PUT', url: `/accounts/${card.id}`, headers: authHeader(user.token), payload });
      expect(res.statusCode).toBe(200);
    };
    return { user, card, save };
  }

  const snapshot = async () => {
    const rows = await prisma.transaction.findMany({ orderBy: { description: 'asc' } });
    return Object.fromEntries(rows.map((row) => [row.description, [day(row.billingMonth), day(row.billingDate)]]));
  };
  const untouchable = async () => {
    const rows = await prisma.transaction.findMany({ orderBy: { id: 'asc' } });
    return rows.map((row) => [row.id, Number(row.amount), row.transactionDate.toISOString()]);
  };
  const others = {
    'outro cartão': [null, '2026-11-29'],
    'outra pessoa': [null, '2026-11-29'],
  };

  it.each(['manual', 'open_finance'] as const)('cartão %s: preencher, trocar e limpar', async (source) => {
    const { save } = await seed(source);
    const before = await untouchable();
    const initial = await snapshot();

    await save({ closingDay: 25, dueDay: 5 });
    expect(await snapshot()).toEqual({
      compra: ['2027-01-01', '2027-01-05'],
      importada: ['2027-03-01', '2027-03-01'],
      'do banco': ['2027-01-01', '2027-01-01'],
      ...others,
    });

    // Reenviar o mesmo ciclo não regrava nenhuma linha.
    const stamps = async () => (await prisma.transaction.findMany({ orderBy: { id: 'asc' } })).map((row) => row.updatedAt.getTime());
    const written = await stamps();
    await save({ closingDay: 25, dueDay: 5 });
    expect(await stamps()).toEqual(written);

    // Fecha dia 30, vence dia 7: a compra de 29/11 fica na fatura que vence em dezembro.
    await save({ closingDay: 30, dueDay: 7 });
    expect(await snapshot()).toEqual({
      compra: ['2026-12-01', '2026-12-07'],
      importada: ['2027-03-01', '2027-03-01'],
      'do banco': ['2026-12-01', '2027-01-01'],
      ...others,
    });

    await save({ closingDay: null, dueDay: null });
    expect(await snapshot()).toEqual(initial);
    expect(await untouchable()).toEqual(before);
  });

  it('o backfill simula sem gravar, aplica uma vez só e desfaz', async () => {
    const { user, card } = await seed('open_finance');
    // Ciclo que já existia antes do mês da fatura ser gravado.
    await prisma.account.update({ where: { id: card.id }, data: { closingDay: 25, dueDay: 5 } });
    const { planBillingBackfill, applyBillingBackfill, undoBillingBackfill } = await import('../../modules/accounts/billing-backfill');
    const before = await untouchable();
    const initial = await snapshot();

    const plan = await planBillingBackfill(user.userId);
    expect(plan).toHaveLength(3);
    expect(await snapshot()).toEqual(initial);

    expect(await applyBillingBackfill(plan)).toHaveLength(3);
    expect(await snapshot()).toMatchObject({ compra: ['2027-01-01', '2027-01-05'], ...others });
    expect(await planBillingBackfill(user.userId)).toEqual([]);
    expect(await applyBillingBackfill(plan)).toEqual([]);

    expect(await undoBillingBackfill(plan)).toHaveLength(3);
    expect(await snapshot()).toEqual(initial);
    expect(await untouchable()).toEqual(before);
  });
});
