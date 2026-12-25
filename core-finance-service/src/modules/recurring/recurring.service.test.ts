jest.mock('../../lib/prisma', () => ({
  prisma: {
    recurringTransaction: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    account: { findFirst: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

const mockLogger = { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() };
jest.mock('../../lib/logger-instance', () => ({ createServiceLogger: () => mockLogger }));
jest.mock('../../lib/billing-service.client', () => ({ billingFeatureGateClient: { getFeatureLimit: jest.fn() } }));
jest.mock('../../lib/plan-usage', () => ({ countTransactionsInMonth: jest.fn() }));
jest.mock('../../lib/category-ownership', () => ({ assertCategoryOwnedBy: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../lib/account-ownership', () => ({
  assertAccountsOwnedBy: jest.fn().mockResolvedValue(undefined),
  assertAccountsAcceptManualEntries: jest.fn().mockResolvedValue(undefined),
}));

import { Prisma } from '@prisma/client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { countTransactionsInMonth } from '../../lib/plan-usage';
import { assertAccountsAcceptManualEntries, assertAccountsOwnedBy } from '../../lib/account-ownership';
import { assertCategoryOwnedBy } from '../../lib/category-ownership';
import { parseDateOnly } from '../../lib/recurrence';
import { prisma } from '../../lib/prisma';
import { MAX_ACTIVE_RULES, MAX_PER_RUN, RecurringService } from './recurring.service';

const checkCreate = jest.fn();
const service = new RecurringService({ checkCreate } as never);

const rt = prisma.recurringTransaction as unknown as Record<string, jest.Mock>;
const accountFindFirst = (prisma as unknown as { account: { findFirst: jest.Mock } }).account.findFirst;
const txClient = {
  recurringTransaction: { updateMany: jest.fn() },
  transaction: { create: jest.fn() },
};

const d = (iso: string) => parseDateOnly(iso);
const NOW = new Date('2026-11-14T15:00:00.000Z'); // 14/11/2026 em Brasília

function rule(overrides: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    userId: 'user-1',
    description: 'Aluguel',
    amount: '1500',
    type: 'expense',
    categoryId: 'cat-1',
    subCategoryId: 'sub-1',
    accountId: 'acc-1',
    startDate: d('2026-11-10'),
    dayOfMonth: 10,
    totalInstallments: null,
    nextOccurrence: 0,
    nextDueDate: d('2026-11-10'),
    active: true,
    category: { name: 'Moradia' },
    account: { name: 'Conta Corrente' },
    ...overrides,
  };
}

const input = {
  description: 'Aluguel',
  amount: 1500,
  type: 'expense' as const,
  categoryId: 'cat-1',
  subCategoryId: 'sub-1',
  accountId: 'acc-1',
  startDate: '2026-11-10',
};

beforeEach(() => {
  jest.resetAllMocks();
  (assertCategoryOwnedBy as jest.Mock).mockResolvedValue(undefined);
  (assertAccountsOwnedBy as jest.Mock).mockResolvedValue(undefined);
  (assertAccountsAcceptManualEntries as jest.Mock).mockResolvedValue(undefined);
  checkCreate.mockResolvedValue(undefined);
  rt.count.mockResolvedValue(0);
  accountFindFirst.mockResolvedValue(null);
  (prisma.account.findMany as jest.Mock).mockResolvedValue([]);
  rt.update.mockResolvedValue({});
  txClient.recurringTransaction.updateMany.mockResolvedValue({ count: 1 });
  txClient.transaction.create.mockResolvedValue({});
  (prisma.$transaction as jest.Mock).mockImplementation((fn: (tx: unknown) => unknown) => fn(txClient));
});

describe('RecurringService.create — cota de transações por mês do plano', () => {
  const limitOf = billingFeatureGateClient.getFeatureLimit as jest.Mock;
  const countOf = countTransactionsInMonth as jest.Mock;

  it('plano sem limite (Pro) cria normalmente e nem consulta a contagem', async () => {
    limitOf.mockResolvedValue(null);
    rt.create.mockResolvedValue(rule());
    rt.findFirst.mockResolvedValue(rule());

    await service.create('user-1', input, NOW);

    expect(countOf).not.toHaveBeenCalled();
    expect(rt.create).toHaveBeenCalled();
  });

  it('recusa (limitReached) e não grava nada quando o mês da ocorrência que sai na hora já está cheio', async () => {
    limitOf.mockResolvedValue(50);
    countOf.mockResolvedValue(50);

    const result = await service.create('user-1', input, NOW);

    expect(result).toMatchObject({ limitReached: true, current: 50, limit: 50, remaining: 0 });
    expect(rt.create).not.toHaveBeenCalled();
    expect(txClient.transaction.create).not.toHaveBeenCalled();
  });

  it('parcelado retroativo: recusa se UM dos meses estourar, mesmo que os outros tenham vaga', async () => {
    limitOf.mockResolvedValue(50);
    countOf.mockImplementation(async (_user: string, { month }: { month: number }) => (month === 10 ? 50 : 3));

    const result = await service.create('user-1', { ...input, startDate: '2026-09-14', totalInstallments: 6 }, NOW);

    expect(result).toMatchObject({ limitReached: true, current: 50, limit: 50 });
    expect(rt.create).not.toHaveBeenCalled();
  });

  it('cria quando todos os meses têm vaga', async () => {
    limitOf.mockResolvedValue(50);
    countOf.mockResolvedValue(10);
    rt.create.mockResolvedValue(rule());
    rt.findFirst.mockResolvedValue(rule());

    const result = await service.create('user-1', input, NOW);

    expect(result).not.toHaveProperty('limitReached');
    expect(rt.create).toHaveBeenCalled();
  });
});

describe('RecurringService.create', () => {
  it('valida categoria e conta do usuário e grava a regra com o dia do mês da primeira data', async () => {
    rt.create.mockResolvedValue(rule({ nextDueDate: d('2026-12-10') }));
    rt.findFirst.mockResolvedValue(rule());

    await service.create('user-1', input, NOW);

    expect(assertCategoryOwnedBy).toHaveBeenCalledWith('user-1', ['cat-1', 'sub-1']);
    expect(assertAccountsOwnedBy).toHaveBeenCalledWith('user-1', ['acc-1']);
    expect(rt.create.mock.calls[0][0].data).toMatchObject({
      userId: 'user-1',
      description: 'Aluguel',
      amount: 1500,
      dayOfMonth: 10,
      totalInstallments: null,
      nextOccurrence: 0,
      startDate: d('2026-11-10'),
      nextDueDate: d('2026-11-10'),
    });
  });

  it('lança na hora a ocorrência cuja data já chegou e devolve quantas saíram', async () => {
    const created = rule();
    rt.create.mockResolvedValue(created);
    rt.findFirst.mockResolvedValue(rule({ nextOccurrence: 1, nextDueDate: d('2026-12-10') }));

    const result = await service.create('user-1', input, NOW);

    expect((result as { generatedNow: number }).generatedNow).toBe(1);
    expect(txClient.transaction.create).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ amount: 1500, category: 'Moradia', generated: 1 });
  });

  it('data de início no futuro: não lança nada agora (o job lança quando a data chegar)', async () => {
    rt.create.mockResolvedValue(rule({ startDate: d('2026-12-05'), nextDueDate: d('2026-12-05') }));
    rt.findFirst.mockResolvedValue(rule({ startDate: d('2026-12-05'), nextDueDate: d('2026-12-05') }));

    const result = await service.create('user-1', { ...input, startDate: '2026-12-05' }, NOW);

    expect((result as { generatedNow: number }).generatedNow).toBe(0);
    expect(txClient.transaction.create).not.toHaveBeenCalled();
  });

  it('parcelado com data no passado recupera as parcelas que já venceram, numeradas', async () => {
    // 3 parcelas já vencidas (set, out, nov) de 6.
    const started = rule({ startDate: d('2026-09-14'), dayOfMonth: 14, nextDueDate: d('2026-09-14'), totalInstallments: 6 });
    rt.create.mockResolvedValue(started);
    rt.findFirst.mockResolvedValue(rule({ totalInstallments: 6, nextOccurrence: 3 }));

    const result = await service.create('user-1', { ...input, startDate: '2026-09-14', totalInstallments: 6 }, NOW);

    expect((result as { generatedNow: number }).generatedNow).toBe(3);
    const created = txClient.transaction.create.mock.calls.map(([args]) => args.data);
    expect(created.map((data) => [data.installmentNumber, data.installmentsTotal, data.transactionDate.toISOString().slice(0, 10)])).toEqual([
      [1, 6, '2026-09-14'],
      [2, 6, '2026-10-14'],
      [3, 6, '2026-11-14'],
    ]);
    // Toda parcela lembra o dia da compra, que é o da primeira.
    expect(created.map((data) => data.purchaseDate.toISOString().slice(0, 10))).toEqual(['2026-09-14', '2026-09-14', '2026-09-14']);
  });

  it.each([
    ['mais de 12 meses atrás', '2025-10-01', /12 meses atras/],
    ['mais de 24 meses à frente', '2028-12-01', /24 meses a frente/],
  ])('recusa a primeira data %s', async (_label, startDate, message) => {
    await expect(service.create('user-1', { ...input, startDate }, NOW)).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(message),
    });
    expect(rt.create).not.toHaveBeenCalled();
  });

  it('recusa passar do teto de regras ativas', async () => {
    rt.count.mockResolvedValue(MAX_ACTIVE_RULES);

    await expect(service.create('user-1', input, NOW)).rejects.toMatchObject({ statusCode: 400 });
    expect(rt.create).not.toHaveBeenCalled();
  });

  it('categoria ou conta de outro usuário é recusada antes de gravar', async () => {
    (assertCategoryOwnedBy as jest.Mock).mockRejectedValue(Object.assign(new Error('Categoria invalida'), { statusCode: 400 }));

    await expect(service.create('user-1', input, NOW)).rejects.toMatchObject({ statusCode: 400 });
    expect(rt.create).not.toHaveBeenCalled();
  });

  it('sem subcategoria nem conta, grava nulos', async () => {
    rt.create.mockResolvedValue(rule({ startDate: d('2026-12-05'), nextDueDate: d('2026-12-05') }));
    rt.findFirst.mockResolvedValue(null);

    const result = await service.create('user-1', { description: 'Salário', amount: 5000, type: 'income', categoryId: 'cat-2', startDate: '2026-12-05' }, NOW);

    expect(rt.create.mock.calls[0][0].data).toMatchObject({ subCategoryId: null, accountId: null, type: 'income' });
    expect(result).toMatchObject({ generatedNow: 0 });
  });
});

describe('RecurringService.create em conta conectada ao banco (TX-06)', () => {
  it('confere a conta antes de gravar a regra', async () => {
    rt.create.mockResolvedValue(rule());
    rt.findFirst.mockResolvedValue(rule());

    await service.create('user-1', input, NOW);

    expect(assertAccountsAcceptManualEntries).toHaveBeenCalledWith('user-1', ['acc-1']);
  });

  it('recusa com 409, sem gravar a regra nem gerar ocorrencias', async () => {
    (assertAccountsAcceptManualEntries as jest.Mock).mockRejectedValue(Object.assign(new Error('conta conectada'), { statusCode: 409 }));

    await expect(service.create('user-1', input, NOW)).rejects.toMatchObject({ statusCode: 409 });

    expect(rt.create).not.toHaveBeenCalled();
    expect(txClient.transaction.create).not.toHaveBeenCalled();
  });

  it('o job gera as ocorrencias de regra em conta manual', async () => {
    rt.findMany.mockResolvedValue([rule()]);

    const result = await service.runDue(NOW);

    expect(result).toEqual({ rules: 1, generated: 1 });
    expect(accountFindFirst).toHaveBeenCalledWith({
      where: { id: 'acc-1', userId: 'user-1', source: 'open_finance' },
      select: { id: true },
    });
    expect(txClient.transaction.create).toHaveBeenCalled();
    expect(rt.update).not.toHaveBeenCalled();
  });

  it('o job PAUSA a regra que ja existia numa conta conectada: nao gera e marca inativa', async () => {
    accountFindFirst.mockResolvedValue({ id: 'acc-1' });
    rt.findMany.mockResolvedValue([rule()]);

    const result = await service.runDue(NOW);

    expect(result).toEqual({ rules: 1, generated: 0 });
    expect(txClient.transaction.create).not.toHaveBeenCalled();
    expect(rt.update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { active: false } });
  });

  it('a pausa registra warn so com o id da regra (sem descricao nem valor)', async () => {
    accountFindFirst.mockResolvedValue({ id: 'acc-1' });

    await service.generateDue(rule() as never, d('2026-11-14'));

    const warn = mockLogger.warn.mock.calls[0];
    expect(warn[0]).toEqual({ ruleId: 'r1' });
    expect(JSON.stringify(warn)).not.toMatch(/Aluguel|1500/);
  });

  it('regra sem conta nao consulta a conta e gera normalmente', async () => {
    const result = await service.generateDue(rule({ accountId: null }) as never, d('2026-11-14'));

    expect(result).toBe(1);
    expect(accountFindFirst).not.toHaveBeenCalled();
  });
});

describe('RecurringService.generateDue', () => {
  const today = d('2026-11-14');

  it('cria a transação da data, com a categoria, a origem do usuário e o vínculo com a regra', async () => {
    const generated = await service.generateDue(rule() as never, today);

    expect(generated).toBe(1);
    expect(txClient.transaction.create.mock.calls[0][0].data).toMatchObject({
      userId: 'user-1',
      description: 'Aluguel',
      type: 'expense',
      categoryId: 'cat-1',
      subCategoryId: 'sub-1',
      accountId: 'acc-1',
      transactionDate: d('2026-11-10'),
      billingDate: d('2026-11-10'),
      status: 'confirmed',
      categorySource: 'user',
      recurringTransactionId: 'r1',
    });
    // Fixo (sem total de parcelas): sem numeração.
    expect(txClient.transaction.create.mock.calls[0][0].data).not.toHaveProperty('installmentNumber');
  });

  it('avança a regra reivindicando o índice esperado (só uma réplica gera cada mês)', async () => {
    await service.generateDue(rule() as never, today);

    expect(txClient.recurringTransaction.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', nextOccurrence: 0, active: true },
      data: { nextOccurrence: 1, nextDueDate: d('2026-12-10') },
    });
  });

  it('se outra réplica já reivindicou a ocorrência, não cria nada', async () => {
    txClient.recurringTransaction.updateMany.mockResolvedValue({ count: 0 });

    expect(await service.generateDue(rule() as never, today)).toBe(0);
    expect(txClient.transaction.create).not.toHaveBeenCalled();
  });

  it('ocorrência já existente na data (violação de unicidade) é tratada como já gerada', async () => {
    (prisma.$transaction as jest.Mock).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '7.0.0' }),
    );

    expect(await service.generateDue(rule() as never, today)).toBe(0);
  });

  it('outros erros do banco sobem', async () => {
    (prisma.$transaction as jest.Mock).mockRejectedValue(new Error('banco fora'));

    await expect(service.generateDue(rule() as never, today)).rejects.toThrow('banco fora');
  });

  it('a última parcela encerra a regra', async () => {
    await service.generateDue(rule({ totalInstallments: 3, nextOccurrence: 2, startDate: d('2026-09-10'), nextDueDate: d('2026-11-10') }) as never, today);

    expect(txClient.recurringTransaction.updateMany.mock.calls[0][0].data).toMatchObject({ nextOccurrence: 3, active: false });
    expect(txClient.transaction.create.mock.calls[0][0].data).toMatchObject({ installmentNumber: 3, installmentsTotal: 3 });
  });

  it('não gera ocorrência futura nem de regra pausada', async () => {
    expect(await service.generateDue(rule({ nextDueDate: d('2026-11-15') }) as never, today)).toBe(0);
    expect(await service.generateDue(rule({ active: false }) as never, today)).toBe(0);
    expect(txClient.transaction.create).not.toHaveBeenCalled();
  });

  it('recupera os meses atrasados de um fixo, na ordem, e para no limite por rodada', async () => {
    const behind = rule({ startDate: d('2020-01-10'), nextDueDate: d('2020-01-10') });

    const generated = await service.generateDue(behind as never, today);

    expect(generated).toBe(MAX_PER_RUN);
  });

  it('o alerta de orçamento roda antes de criar e uma falha dele não impede o lançamento', async () => {
    checkCreate.mockRejectedValue(new Error('notificação fora do ar'));

    expect(await service.generateDue(rule() as never, today)).toBe(1);
    expect(checkCreate).toHaveBeenCalledWith('user-1', {
      categoryId: 'cat-1',
      transactionDate: d('2026-11-10'),
      billingMonth: null,
      amount: 1500,
      type: 'expense',
    });
  });

  it('sem categoria, não marca origem da categoria', async () => {
    await service.generateDue(rule({ categoryId: null, subCategoryId: null }) as never, today);

    expect(txClient.transaction.create.mock.calls[0][0].data).not.toHaveProperty('categorySource');
  });

  it('dia 31 em mês curto cai no último dia e a seguinte volta ao 31', async () => {
    const monthEnd = rule({ startDate: d('2026-01-31'), dayOfMonth: 31, nextOccurrence: 1, nextDueDate: d('2026-02-28') });

    await service.generateDue(monthEnd as never, d('2026-02-28'));

    expect(txClient.transaction.create.mock.calls[0][0].data.transactionDate).toEqual(d('2026-02-28'));
    expect(txClient.recurringTransaction.updateMany.mock.calls[0][0].data.nextDueDate).toEqual(d('2026-03-31'));
  });
});

describe('RecurringService.runDue', () => {
  it('gera o que venceu em cada regra ativa e conta', async () => {
    rt.findMany.mockResolvedValue([rule(), rule({ id: 'r2' })]);

    const result = await service.runDue(NOW);

    expect(result).toEqual({ rules: 2, generated: 2 });
    expect(rt.findMany).toHaveBeenCalledWith({
      where: { active: true, nextDueDate: { lte: d('2026-11-14') } },
      orderBy: { nextDueDate: 'asc' },
      take: 500,
    });
  });

  it('a falha de uma regra não derruba as demais', async () => {
    rt.findMany.mockResolvedValue([rule(), rule({ id: 'r2' })]);
    (prisma.$transaction as jest.Mock).mockRejectedValueOnce(new Error('quebrou')).mockImplementation((fn: (tx: unknown) => unknown) => fn(txClient));

    expect(await service.runDue(NOW)).toEqual({ rules: 2, generated: 1 });
  });

  it('usa a hora atual quando não recebe uma', async () => {
    rt.findMany.mockResolvedValue([]);
    expect(await service.runDue()).toEqual({ rules: 0, generated: 0 });
  });
});

describe('RecurringService.setActive', () => {
  it('rule inexistente ou de outro usuário: notFound', async () => {
    rt.findFirst.mockResolvedValue(null);
    expect(await service.setActive('user-1', 'r1', false, NOW)).toEqual({ notFound: true });
  });

  it('parcelamento não pausa', async () => {
    rt.findFirst.mockResolvedValue(rule({ totalInstallments: 6 }));
    expect(await service.setActive('user-1', 'r1', false, NOW)).toEqual({ installments: true });
    expect(rt.update).not.toHaveBeenCalled();
  });

  it('pausar só marca como inativa', async () => {
    rt.findFirst.mockResolvedValue(rule());
    rt.update.mockResolvedValue(rule({ active: false }));

    const result = await service.setActive('user-1', 'r1', false, NOW);

    expect(rt.update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { active: false } });
    expect(result).toMatchObject({ rule: { active: false } });
  });

  it('retomar pula os meses em que ficou pausada, voltando na próxima data que não passou', async () => {
    // Pausada desde a ocorrência 0 (10/11) e hoje é 14/11 → a próxima é 10/12 (índice 1).
    rt.findFirst.mockResolvedValue(rule({ active: false }));
    rt.update.mockResolvedValue(rule({ active: true, nextOccurrence: 1, nextDueDate: d('2026-12-10') }));

    await service.setActive('user-1', 'r1', true, NOW);

    expect(rt.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { active: true, nextOccurrence: 1, nextDueDate: d('2026-12-10') },
    });
  });

  it('retomar em conta conectada recusa com 409 e nao altera a regra', async () => {
    rt.findFirst.mockResolvedValue(rule({ active: false }));
    (assertAccountsAcceptManualEntries as jest.Mock).mockRejectedValue(Object.assign(new Error('conta conectada'), { statusCode: 409 }));

    await expect(service.setActive('user-1', 'r1', true, NOW)).rejects.toMatchObject({ statusCode: 409 });

    expect(assertAccountsAcceptManualEntries).toHaveBeenCalledWith('user-1', ['acc-1']);
    expect(rt.update).not.toHaveBeenCalled();
  });

  it('retomar volta a funcionar quando a conta voltou a ser manual', async () => {
    rt.findFirst.mockResolvedValue(rule({ active: false }));
    rt.update.mockResolvedValue(rule({ active: true, nextOccurrence: 1, nextDueDate: d('2026-12-10') }));

    const result = await service.setActive('user-1', 'r1', true, NOW);

    expect(assertAccountsAcceptManualEntries).toHaveBeenCalledWith('user-1', ['acc-1']);
    expect(result).toMatchObject({ rule: { active: true } });
  });

  it('pausar em conta conectada continua permitido (nao confere a conta)', async () => {
    rt.findFirst.mockResolvedValue(rule());
    rt.update.mockResolvedValue(rule({ active: false }));

    await service.setActive('user-1', 'r1', false, NOW);

    expect(assertAccountsAcceptManualEntries).not.toHaveBeenCalled();
  });

  it('pedir o estado em que a regra já está não muda nada', async () => {
    rt.findFirst.mockResolvedValue(rule());

    const result = await service.setActive('user-1', 'r1', true, NOW);

    expect(rt.update).not.toHaveBeenCalled();
    expect(result).toMatchObject({ rule: { active: true } });
  });
});

describe('RecurringService.list / delete', () => {
  it('lista as regras do usuário, ativas primeiro, com valor em number e progresso', async () => {
    rt.findMany.mockResolvedValue([rule({ totalInstallments: 10, nextOccurrence: 3 })]);

    const result = await service.list('user-1');

    expect(rt.findMany.mock.calls[0][0].where).toEqual({ userId: 'user-1' });
    expect(result[0]).toMatchObject({ amount: 1500, totalInstallments: 10, generated: 3, category: 'Moradia', account: 'Conta Corrente' });
  });

  it('categoria e conta removidas viram null na lista', async () => {
    rt.findMany.mockResolvedValue([rule({ category: null, account: null })]);

    expect((await service.list('user-1'))[0]).toMatchObject({ category: null, account: null });
  });

  it('exclui só do próprio usuário; sem linha afetada é notFound', async () => {
    rt.deleteMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });

    expect(await service.delete('user-1', 'r1')).toEqual({ ok: true });
    expect(await service.delete('user-1', 'r1')).toEqual({ notFound: true });
    expect(rt.deleteMany).toHaveBeenCalledWith({ where: { id: 'r1', userId: 'user-1' } });
  });
});

describe('mês da fatura das ocorrências', () => {
  const accounts = () => (prisma.account.findMany as jest.Mock);
  const cardRow = { id: 'acc-1', type: 'credit_card', closingDay: 25, dueDay: 5, closeDate: null, dueDate: null };
  const generated = () =>
    txClient.transaction.create.mock.calls.map(([args]) => [
      args.data.transactionDate.toISOString().slice(0, 10),
      args.data.billingMonth?.toISOString().slice(0, 10) ?? null,
      args.data.billingDate.toISOString().slice(0, 10),
    ]);

  beforeEach(() => accounts().mockResolvedValue([cardRow]));

  it('parcelas projetam pelo índice, atravessando a virada do ano', async () => {
    await service.generateDue(
      rule({ startDate: d('2026-11-29'), nextDueDate: d('2026-11-29'), dayOfMonth: 29, totalInstallments: 3 }) as never,
      d('2027-02-01'),
    );

    expect(generated()).toEqual([
      ['2026-11-29', '2027-01-01', '2027-01-05'],
      ['2026-12-29', '2027-02-01', '2027-02-05'],
      ['2027-01-29', '2027-03-01', '2027-03-05'],
    ]);
    expect(accounts()).toHaveBeenCalledTimes(1);
  });

  it('parcela iniciada em 29/01 com fechamento 30 não pula fevereiro', async () => {
    accounts().mockResolvedValue([{ ...cardRow, closingDay: 30, dueDay: 7 }]);

    await service.generateDue(
      rule({ startDate: d('2027-01-29'), nextDueDate: d('2027-01-29'), dayOfMonth: 29, totalInstallments: 3 }) as never,
      d('2027-04-01'),
    );

    expect(generated().map(([, month]) => month)).toEqual(['2027-02-01', '2027-03-01', '2027-04-01']);
  });

  it('o alerta de orçamento recebe o mês da fatura de cada ocorrência', async () => {
    await service.generateDue(rule({ startDate: d('2026-11-29'), nextDueDate: d('2026-11-29'), dayOfMonth: 29 }) as never, d('2026-12-01'));

    expect(checkCreate.mock.calls[0][1]).toMatchObject({ transactionDate: d('2026-11-29'), billingMonth: d('2027-01-01') });
  });

  it('lançamento fixo usa a data de cada ocorrência', async () => {
    accounts().mockResolvedValue([{ ...cardRow, closingDay: 30, dueDay: 7 }]);

    await service.generateDue(
      rule({ startDate: d('2027-01-29'), nextDueDate: d('2027-01-29'), dayOfMonth: 29 }) as never,
      d('2027-04-01'),
    );

    // Em fevereiro o fechamento 30 vale o dia 28: a ocorrência do dia 28 já é da fatura de março.
    expect(generated().map(([, month]) => month)).toEqual(['2027-02-01', '2027-04-01', '2027-04-01']);
  });

  it.each([
    ['cartão sem ciclo', [{ ...cardRow, closingDay: null, dueDay: null }]],
    ['conta comum', [{ ...cardRow, type: 'checking' }]],
  ])('%s: sem mês da fatura e vencimento na própria data', async (_name, rows) => {
    accounts().mockResolvedValue(rows);

    await service.generateDue(rule() as never, d('2026-11-10'));

    expect(generated()).toEqual([['2026-11-10', null, '2026-11-10']]);
  });
});
