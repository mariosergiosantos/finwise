import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser, seedSystemCategories } from './helpers/auth';
import { freeFeatures, proFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';
import { occurrenceDate, todayInBrazil } from '../../lib/recurrence';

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

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** Hoje (Brasilia) e uma data N meses atras no mesmo dia (limitado a 28, para existir em todo mes). */
function dates() {
  const today = todayInBrazil();
  const day = Math.min(today.getUTCDate(), 28);
  const monthsAgo = (months: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - months, day));
  const monthsAhead = (months: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + months, day));
  return { today, day, monthsAgo, monthsAhead };
}

async function runDue(now?: Date) {
  // Import dinamico: o runtime faz jest.resetModules() e o service precisa do mesmo Prisma do app.
  const { recurringService } = await import('../../modules/recurring/recurring.service');
  return recurringService.runDue(now);
}

async function setup(features = proFeatures()) {
  const cats = await seedSystemCategories(prisma);
  const user = makeUser(app);
  await stubBillingFeatures(WIREMOCK_URL, user.userId, features);
  return { cats, user };
}

function createRule(token: string, payload: Record<string, unknown>) {
  return app.inject({ method: 'POST', url: '/transactions/recurring', headers: authHeader(token), payload });
}

const base = (cats: { parentId: string; subId: string }) => ({
  description: 'Aluguel',
  amount: 1500,
  type: 'expense',
  categoryId: cats.parentId,
  subCategoryId: cats.subId,
});

describe('Jornada: lancamento fixo mensal', () => {
  it('lanca na hora a ocorrencia de hoje e as dos proximos meses saem quando a data chega, sem duplicar', async () => {
    const { cats, user } = await setup();
    const { today, day, monthsAhead } = dates();

    const res = await createRule(user.token, { ...base(cats), startDate: iso(today) });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body).toMatchObject({ generatedNow: 1, generated: 1, amount: 1500, totalInstallments: null, active: true });

    const first = await prisma.transaction.findMany({ where: { userId: user.userId } });
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      description: 'Aluguel',
      type: 'expense',
      status: 'confirmed',
      categoryId: cats.parentId,
      recurringTransactionId: body.id,
      installmentNumber: null,
    });
    expect(iso(first[0].transactionDate)).toBe(iso(today));

    // Rodar de novo no mesmo dia nao duplica.
    expect((await runDue()).generated).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(1);

    // Um mes depois, o job lanca a ocorrencia do novo mes.
    const nextMonth = new Date(Date.UTC(monthsAhead(1).getUTCFullYear(), monthsAhead(1).getUTCMonth(), Math.max(day, today.getUTCDate()), 12));
    const later = await runDue(nextMonth);
    expect(later).toMatchObject({ rules: 1, generated: 1 });
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(2);
  });

  it('o lancamento entra no saldo da conta e nos totais do mes como qualquer transacao', async () => {
    const { cats, user } = await setup();
    const { today } = dates();
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Conta Corrente', type: 'checking', initialBalance: 2000 },
    });

    await createRule(user.token, { ...base(cats), startDate: iso(today), accountId: account.id });

    const summary = await app.inject({ method: 'GET', url: '/accounts/summary', headers: authHeader(user.token) });
    expect(summary.json().accounts[0].balance).toBe(500);

    const list = await app.inject({
      method: 'GET',
      url: `/transactions/summary?month=${today.getUTCMonth() + 1}&year=${today.getUTCFullYear()}`,
      headers: authHeader(user.token),
    });
    expect(list.json()).toMatchObject({ totalExpenses: 1500 });
  });

  it('data futura: nao lanca agora (nada de saldo antecipado) e a lista mostra a proxima data', async () => {
    const { cats, user } = await setup();
    const { monthsAhead } = dates();

    const res = await createRule(user.token, { ...base(cats), startDate: iso(monthsAhead(1)) });

    expect(res.json()).toMatchObject({ generatedNow: 0, generated: 0 });
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);

    const list = await app.inject({ method: 'GET', url: '/transactions/recurring', headers: authHeader(user.token) });
    expect(list.json()).toHaveLength(1);
    expect(list.json()[0]).toMatchObject({ description: 'Aluguel', category: 'Alimentacao', nextDueDate: `${iso(monthsAhead(1))}T00:00:00.000Z` });
  });

  it('pausar interrompe os lancamentos; retomar nao despeja os meses parados', async () => {
    const { cats, user } = await setup();
    const { today, monthsAgo } = dates();
    // Comecou ha 3 meses: 4 ocorrencias (3 meses atras ... hoje) saem de uma vez ao criar.
    const created = await createRule(user.token, { ...base(cats), startDate: iso(monthsAgo(3)) });
    expect(created.json().generatedNow).toBe(4);
    const id = created.json().id as string;

    const paused = await app.inject({ method: 'PATCH', url: `/transactions/recurring/${id}`, headers: authHeader(user.token), payload: { active: false } });
    expect(paused.statusCode).toBe(200);
    expect(paused.json().active).toBe(false);

    // Dois meses depois, pausada: nada e gerado.
    const farLater = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 2, 28, 12));
    expect((await runDue(farLater)).generated).toBe(0);

    const resumed = await app.inject({ method: 'PATCH', url: `/transactions/recurring/${id}`, headers: authHeader(user.token), payload: { active: true } });
    expect(resumed.statusCode).toBe(200);
    // Voltou na proxima data que ainda nao passou (hoje, no relogio real), nao nos meses parados.
    expect(new Date(resumed.json().nextDueDate).getTime()).toBeGreaterThanOrEqual(occurrenceDate(today, today.getUTCDate(), 1).getTime());
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(4);
  });

  it('excluir a regra preserva o que ja foi lancado', async () => {
    const { cats, user } = await setup();
    const { today } = dates();
    const created = await createRule(user.token, { ...base(cats), startDate: iso(today) });

    const del = await app.inject({ method: 'DELETE', url: `/transactions/recurring/${created.json().id}`, headers: authHeader(user.token) });

    expect(del.statusCode).toBe(204);
    expect(await prisma.recurringTransaction.count()).toBe(0);
    const kept = await prisma.transaction.findMany({ where: { userId: user.userId } });
    expect(kept).toHaveLength(1);
    expect(kept[0].recurringTransactionId).toBeNull();

    const again = await app.inject({ method: 'DELETE', url: `/transactions/recurring/${created.json().id}`, headers: authHeader(user.token) });
    expect(again.statusCode).toBe(404);
  });

  it('a dona de uma regra nao e vista nem alterada por outro usuario', async () => {
    const { cats, user } = await setup();
    const other = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, other.userId, proFeatures());
    const { monthsAhead } = dates();
    const created = await createRule(user.token, { ...base(cats), startDate: iso(monthsAhead(1)) });
    const id = created.json().id as string;

    const list = await app.inject({ method: 'GET', url: '/transactions/recurring', headers: authHeader(other.token) });
    expect(list.json()).toEqual([]);
    const pause = await app.inject({ method: 'PATCH', url: `/transactions/recurring/${id}`, headers: authHeader(other.token), payload: { active: false } });
    expect(pause.statusCode).toBe(404);
    const del = await app.inject({ method: 'DELETE', url: `/transactions/recurring/${id}`, headers: authHeader(other.token) });
    expect(del.statusCode).toBe(404);
    expect(await prisma.recurringTransaction.count()).toBe(1);
  });
});

describe('Jornada: compra parcelada', () => {
  it('10x: lanca as parcelas vencidas numeradas e a regra se encerra na ultima', async () => {
    const { cats, user } = await setup();
    const { monthsAgo, today } = dates();

    // Comprou ha 2 meses em 3x: as 3 parcelas (2 meses atras, mes passado e hoje) saem de uma vez.
    const res = await createRule(user.token, { ...base(cats), description: 'Notebook', amount: 400, startDate: iso(monthsAgo(2)), totalInstallments: 3 });

    expect(res.json()).toMatchObject({ generatedNow: 3, generated: 3, totalInstallments: 3, active: false });
    const parcels = await prisma.transaction.findMany({ where: { userId: user.userId }, orderBy: { transactionDate: 'asc' } });
    expect(parcels.map((t) => [t.installmentNumber, t.installmentsTotal])).toEqual([[1, 3], [2, 3], [3, 3]]);
    expect(iso(parcels[2].transactionDate)).toBe(iso(occurrenceDate(monthsAgo(2), monthsAgo(2).getUTCDate(), 2)));
    expect(iso(parcels[2].transactionDate) <= iso(today)).toBe(true);

    // Encerrada: o job nao lanca mais nada.
    const farLater = new Date(Date.UTC(today.getUTCFullYear() + 1, 0, 15, 12));
    expect((await runDue(farLater)).generated).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(3);
  });

  it('parcelas futuras so saem quando a data chega, uma por mes', async () => {
    const { cats, user } = await setup();
    const { today, day } = dates();

    const res = await createRule(user.token, { ...base(cats), description: 'Geladeira', amount: 300, startDate: iso(today), totalInstallments: 4 });
    expect(res.json()).toMatchObject({ generatedNow: 1, generated: 1, active: true });

    const twoMonthsLater = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 2, Math.max(day, today.getUTCDate()), 12));
    expect((await runDue(twoMonthsLater)).generated).toBe(2);

    const parcels = await prisma.transaction.findMany({ where: { userId: user.userId }, orderBy: { installmentNumber: 'asc' } });
    expect(parcels.map((t) => t.installmentNumber)).toEqual([1, 2, 3]);
  });

  it('parcelamento nao pode ser pausado (409)', async () => {
    const { cats, user } = await setup();
    const { monthsAhead } = dates();
    const created = await createRule(user.token, { ...base(cats), startDate: iso(monthsAhead(1)), totalInstallments: 6 });

    const res = await app.inject({ method: 'PATCH', url: `/transactions/recurring/${created.json().id}`, headers: authHeader(user.token), payload: { active: false } });

    expect(res.statusCode).toBe(409);
  });

  it('as parcelas nao esbarram no limite de transacoes do plano gratuito', async () => {
    const { cats, user } = await setup(freeFeatures({ transactions: 1 }));
    const { monthsAgo } = dates();

    const res = await createRule(user.token, { ...base(cats), startDate: iso(monthsAgo(2)), totalInstallments: 3 });

    expect(res.statusCode).toBe(201);
    expect(res.json().generatedNow).toBe(3);
  });
});

describe('Jornada: validacao e concorrencia', () => {
  it('recusa categoria de outro usuario, data muito antiga ou muito a frente e dados invalidos', async () => {
    const { cats, user } = await setup();
    const { monthsAgo, monthsAhead } = dates();
    const privateCategory = await prisma.category.create({
      data: { name: 'Privada', userId: makeUser(app).userId, transactionType: 'expense' },
    });

    expect((await createRule(user.token, { ...base(cats), categoryId: privateCategory.id, startDate: iso(monthsAhead(1)) })).statusCode).toBe(400);
    expect((await createRule(user.token, { ...base(cats), startDate: iso(monthsAgo(13)) })).statusCode).toBe(400);
    expect((await createRule(user.token, { ...base(cats), startDate: iso(monthsAhead(25)) })).statusCode).toBe(400);
    expect((await createRule(user.token, { ...base(cats), startDate: '2026-02-31' })).statusCode).toBe(400);
    expect((await createRule(user.token, { ...base(cats), amount: 0, startDate: iso(monthsAhead(1)) })).statusCode).toBe(400);
    expect((await createRule(user.token, { ...base(cats), totalInstallments: 1, startDate: iso(monthsAhead(1)) })).statusCode).toBe(400);
    expect((await createRule(user.token, { ...base(cats), totalInstallments: 61, startDate: iso(monthsAhead(1)) })).statusCode).toBe(400);
    expect(await prisma.recurringTransaction.count()).toBe(0);
  });

  it('exige autenticacao (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/transactions/recurring' });
    expect(res.statusCode).toBe(401);
  });

  it('varias execucoes do job ao mesmo tempo geram cada ocorrencia uma unica vez', async () => {
    const { cats, user } = await setup();
    const { today, day } = dates();
    // Regra com 3 meses de atraso, criada direto no banco para o job encontrar tudo pendente.
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 3, day));
    await prisma.recurringTransaction.create({
      data: {
        userId: user.userId,
        description: 'Assinatura',
        amount: 30,
        type: 'expense',
        categoryId: cats.parentId,
        startDate: start,
        dayOfMonth: day,
        nextOccurrence: 0,
        nextDueDate: start,
      },
    });

    await Promise.all([runDue(), runDue(), runDue(), runDue()]);

    const rows = await prisma.transaction.findMany({ where: { userId: user.userId } });
    expect(rows).toHaveLength(4); // 3 meses atras, 2, 1 e o atual
    expect(new Set(rows.map((t) => iso(t.transactionDate))).size).toBe(4);
    const rule = await prisma.recurringTransaction.findFirstOrThrow({ where: { userId: user.userId } });
    expect(rule.nextOccurrence).toBe(4);
  });
});

describe('Jornada: cota mensal do plano gratuito', () => {
  it('lancamento retroativo que estoura a cota de um mes volta 402 e nao grava regra nem transacoes', async () => {
    // 1 lancamento por mes: o parcelado de 3 parcelas (mes passado, retrasado e atual) cabe, mas
    // um mes ja ocupado por um lancamento manual faz o conjunto ser recusado inteiro.
    const { cats, user } = await setup(freeFeatures({ transactions: 1 }));
    const { today, monthsAgo } = dates();

    await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'Manual',
        amount: 10,
        type: 'expense',
        transactionDate: monthsAgo(1),
        billingDate: monthsAgo(1),
        status: 'confirmed',
        source: 'manual',
      },
    });

    const res = await createRule(user.token, {
      ...base(cats),
      startDate: iso(monthsAgo(2)),
      totalInstallments: 3,
    });

    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'transactions_per_month', limit: 1, current: 1 });
    expect(await prisma.recurringTransaction.count({ where: { userId: user.userId } })).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(1);

    // Com a vaga livre (so o mes atual), o mesmo usuario cria normalmente.
    const ok = await createRule(user.token, { ...base(cats), startDate: iso(today) });
    expect(ok.statusCode).toBe(201);
  });

  it('o job continua lancando as ocorrencias de regras que ja existem, mesmo com o mes cheio', async () => {
    const { cats, user } = await setup(freeFeatures({ transactions: 1 }));
    const { today, day, monthsAhead } = dates();

    expect((await createRule(user.token, { ...base(cats), startDate: iso(today) })).statusCode).toBe(201);

    const nextMonth = new Date(Date.UTC(monthsAhead(1).getUTCFullYear(), monthsAhead(1).getUTCMonth(), Math.max(day, today.getUTCDate()), 12));
    expect((await runDue(nextMonth)).generated).toBe(1);
  });
});

describe('Jornada: mes da fatura das parcelas no cartao com ciclo', () => {
  it('projeta as parcelas pelo indice, atravessando a virada do ano', async () => {
    const { cats, user } = await setup();
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Cartao', type: 'credit_card', closingDay: 25, dueDay: 5 },
    });
    // Regra gravada direto, com datas fixas: a criacao pela rota depende do dia de hoje.
    await prisma.recurringTransaction.create({
      data: {
        userId: user.userId,
        description: 'Notebook',
        amount: 300,
        type: 'expense',
        categoryId: cats.parentId,
        accountId: account.id,
        startDate: new Date('2026-11-29'),
        dayOfMonth: 29,
        totalInstallments: 3,
        nextOccurrence: 0,
        nextDueDate: new Date('2026-11-29'),
      },
    });

    await runDue(new Date('2027-02-10T15:00:00.000Z'));

    const rows = await prisma.transaction.findMany({ where: { userId: user.userId }, orderBy: { transactionDate: 'asc' } });
    expect(rows.map((row) => [iso(row.transactionDate), row.billingMonth && iso(row.billingMonth), iso(row.billingDate)])).toEqual([
      ['2026-11-29', '2027-01-01', '2027-01-05'],
      ['2026-12-29', '2027-02-01', '2027-02-05'],
      ['2027-01-29', '2027-03-01', '2027-03-05'],
    ]);
  });
});
