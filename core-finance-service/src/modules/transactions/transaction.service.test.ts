jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      createManyAndReturn: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    importedFile: {
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    account: { findFirst: jest.fn(), findMany: jest.fn() },
    goalContribution: { deleteMany: jest.fn(), findFirst: jest.fn() },
    creditCardBill: { findMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('../goals/goal.service', () => ({
  goalService: { reopenIfBelowTarget: jest.fn().mockResolvedValue(undefined) },
}));

jest.mock('../investments/investment-movement.service', () => ({
  investmentMovementService: { deleteMovement: jest.fn() },
}));

jest.mock('../../lib/account-ownership', () => ({
  assertAccountsOwnedBy: jest.fn().mockResolvedValue(undefined),
  assertAccountsAcceptManualEntries: jest.fn().mockResolvedValue(undefined),
  CONNECTED_ACCOUNT_MANUAL_ENTRY_MESSAGE: 'conta conectada',
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

const mockFindAll = jest.fn();
const mockFindAllForCategorization = jest.fn();
jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => ({
    findAll: (...args: unknown[]) => mockFindAll(...args),
    findAllForCategorization: (...args: unknown[]) => mockFindAllForCategorization(...args),
  })),
}));

const mockParse = jest.fn();
jest.mock('../invoices/invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => ({
    parse: (...args: unknown[]) => mockParse(...args),
  })),
}));

const mockCheckCreate = jest.fn();
const mockCheckUpdate = jest.fn();
const mockCheckInserted = jest.fn();
jest.mock('../budgets/budget-alert.service', () => ({
  BudgetAlertService: jest.fn().mockImplementation(() => ({
    checkCreate: (...args: unknown[]) => mockCheckCreate(...args),
    checkUpdate: (...args: unknown[]) => mockCheckUpdate(...args),
    checkInserted: (...args: unknown[]) => mockCheckInserted(...args),
  })),
}));

jest.mock('../../lib/file-parser', () => ({
  FileParser: { extractTextFromBuffer: jest.fn() },
}));

jest.mock('../../lib/ai-service.client', () => ({
  aiServiceClient: { extractTransactions: jest.fn() },
}));

jest.mock('../categorization/transaction-categorizer', () => ({
  transactionCategorizer: { categorize: jest.fn(), learn: jest.fn(), learnMany: jest.fn() },
}));

jest.mock('../categorization/categorization-rule.service', () => ({
  categorizationRuleService: { countSimilar: jest.fn(), applyToSimilar: jest.fn() },
}));

jest.mock('../refunds/refund.service', () => ({ refundService: { detectForUser: jest.fn() } }));
jest.mock('../transfer-detection/transfer-detection.service', () => ({
  transferDetectionService: { unflagPair: jest.fn(), releasePartners: jest.fn(), detectForUser: jest.fn() },
}));

import { prisma } from '../../lib/prisma';
import { assertAccountsAcceptManualEntries, CONNECTED_ACCOUNT_MANUAL_ENTRY_MESSAGE } from '../../lib/account-ownership';
import { goalService } from '../goals/goal.service';
import { investmentMovementService } from '../investments/investment-movement.service';
import { refundService } from '../refunds/refund.service';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { AUTO_DETECTION_WINDOW_DAYS } from '../transfer-detection/transfer-detection.constants';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { FileParser } from '../../lib/file-parser';
import { aiServiceClient } from '../../lib/ai-service.client';
import { categorizationRuleService } from '../categorization/categorization-rule.service';
import { transactionCategorizer } from '../categorization/transaction-categorizer';
import { EXPORT_TRANSACTION_LIMIT, TransactionService } from './transaction.service';

const getFeatureLimit = billingFeatureGateClient.getFeatureLimit as jest.Mock;
const extractText = FileParser.extractTextFromBuffer as jest.Mock;
const aiExtract = aiServiceClient.extractTransactions as jest.Mock;
const categorize = transactionCategorizer.categorize as jest.Mock;
const learn = transactionCategorizer.learn as jest.Mock;
const learnMany = transactionCategorizer.learnMany as jest.Mock;
const countSimilar = categorizationRuleService.countSimilar as jest.Mock;
const applyToSimilar = categorizationRuleService.applyToSimilar as jest.Mock;

const assertManualEntries = assertAccountsAcceptManualEntries as jest.Mock;
const connectedRefusal = () => Object.assign(new Error(CONNECTED_ACCOUNT_MANUAL_ENTRY_MESSAGE), { statusCode: 409 });

const unflagPair = transferDetectionService.unflagPair as jest.Mock;
const deleteInvestmentMovement = investmentMovementService.deleteMovement as jest.Mock;
const detectForUser = transferDetectionService.detectForUser as jest.Mock;

const CATEGORIES = [
  { id: 'cat-outros', name: 'Outros', parent_id: null },
  { id: 'sub-naoclass', name: 'Não Classificado', parent_id: 'cat-outros' },
  { id: 'cat-alim', name: 'Alimentação', parent_id: null },
  { id: 'sub-mercado', name: 'Mercado', parent_id: 'cat-alim' },
];

const service = new TransactionService();

function createArgs() {
  return (prisma.transaction.create as jest.Mock).mock.calls[0][0].data;
}

beforeEach(() => {
  jest.resetAllMocks();
  mockFindAll.mockResolvedValue(CATEGORIES);
  mockFindAllForCategorization.mockResolvedValue(CATEGORIES);
  unflagPair.mockResolvedValue(undefined);
  detectForUser.mockResolvedValue({});
  (prisma.account.findMany as jest.Mock).mockResolvedValue([]);
  // Por padrao todo importedFileId informado e do usuario; os testes de IMP-08 mudam isto.
  (prisma.importedFile.count as jest.Mock).mockImplementation(async ({ where }: any) => where.id.in.length);
});

/** Contas que o resolvedor do ciclo lê. */
const cardAccounts = (account: Record<string, unknown>) =>
  (prisma.account.findMany as jest.Mock).mockResolvedValue([
    { id: 'card-1', type: 'credit_card', closingDay: null, dueDay: null, closeDate: null, dueDate: null, ...account },
  ]);

/** Mês de competência: o da fatura; sem ele, o da compra. */
const competence = (gte: Date, lte: Date) => ({ OR: [{ billingMonth: { gte, lte } }, { billingMonth: null, transactionDate: { gte, lte } }] });
const months = (year: number, month: number, endYear = year, endMonth = month) =>
  competence(new Date(Date.UTC(year, month - 1, 1)), new Date(Date.UTC(endYear, endMonth, 0, 23, 59, 59, 999)));

/** Visão por fatura: a do banco (ou o vencimento) e, na linha ajustada à mão, o mês escolhido. */
const invoiceMonth = (range: unknown) => ({
  OR: [
    { billingMonthLockedAt: null, bill: { dueDate: range } },
    { billingMonthLockedAt: null, billId: null, billingDate: range },
    { billingMonthLockedAt: { not: null }, billingMonth: range },
  ],
});

describe('TransactionService.exportRows', () => {
  it('usa os mesmos filtros da listagem, sem paginacao, e converte o valor para numero', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { description: 'Mercado', amount: '50.50', type: 'expense' },
    ]);

    const { rows, truncated } = await service.exportRows('user-1', {
      page: 3, limit: 10, year: 2026, month: 5, category_id: 'cat-alim', type: 'expense', search: 'mercado',
    } as any);

    const call = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0];
    expect(call.where).toMatchObject({
      userId: 'user-1',
      categoryId: 'cat-alim',
      type: 'expense',
      description: { contains: 'mercado', mode: 'insensitive' },
    });
    expect(call.where.AND).toEqual([months(2026, 5)]);
    expect(call.skip).toBeUndefined();
    expect(call.take).toBe(EXPORT_TRANSACTION_LIMIT + 1);
    expect(truncated).toBe(false);
    expect(call.orderBy).toEqual([{ transactionDate: 'desc' }, { createdAt: 'desc' }]);
    expect(rows).toEqual([{ description: 'Mercado', amount: 50.5, type: 'expense' }]);
  });

  it('exporta na mesma ordem escolhida na listagem', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

    await service.exportRows('user-1', { page: 1, limit: 20, sort: 'description', order: 'desc' } as any);

    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].orderBy[0]).toEqual({ description: 'desc' });
  });

  it('passou do teto: devolve so o teto e avisa que cortou', async () => {
    const many = Array.from({ length: EXPORT_TRANSACTION_LIMIT + 1 }, (_, i) => ({ description: `t${i}`, amount: '1.00', type: 'expense' }));
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue(many);

    const result = await service.exportRows('user-1', { page: 1, limit: 20 } as any);

    expect(result.truncated).toBe(true);
    expect(result.rows).toHaveLength(EXPORT_TRANSACTION_LIMIT);
    expect(result.rows[0].amount).toBe(1);
  });

  it('exatamente no teto não é corte', async () => {
    const exact = Array.from({ length: EXPORT_TRANSACTION_LIMIT }, (_, i) => ({ description: `t${i}`, amount: '1.00', type: 'expense' }));
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue(exact);

    expect((await service.exportRows('user-1', { page: 1, limit: 20 } as any)).truncated).toBe(false);
  });

  it('inclui transferencias (como a listagem), sem filtro de totais', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

    await service.exportRows('user-1', { page: 1, limit: 20 } as any);

    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where).not.toHaveProperty('excludedFromTotals');
  });
});

describe('TransactionService.list', () => {
  it('aplica filtro por ano+mês e demais filtros, mapeia amount e date', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { id: 't1', amount: '50.5', transactionDate: new Date('2026-05-10') },
    ]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(1);

    const result = await service.list('user-1', {
      page: 2, limit: 10, year: 2026, month: 5,
      category_id: 'cat-alim', sub_category_id: 'sub-mercado', account_id: 'acc-nubank',
      status: 'confirmed', type: 'expense', search: 'mercado',
    } as any);

    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where).toMatchObject({
      userId: 'user-1',
      categoryId: 'cat-alim',
      subCategoryId: 'sub-mercado',
      accountId: 'acc-nubank',
      status: 'confirmed',
      type: 'expense',
      description: { contains: 'mercado', mode: 'insensitive' },
    });
    expect(where.AND).toEqual([months(2026, 5)]);
    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].skip).toBe(10);
    expect(result.data[0]).toMatchObject({ amount: 50.5 });
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 1 });
  });

  describe('estorno vinculado', () => {
    const linked = {
      id: 't1', userId: 'user-1', amount: '100', offsetAmount: '30', transactionDate: new Date('2026-05-10'),
      refundOf: [],
      refundedBy: [{ amount: '30', refund: { id: 't2', description: 'ESTORNO LOJA', transactionDate: new Date('2026-05-12') } }],
    };

    beforeEach(() => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([linked]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(1);
    });

    it('devolve o valor cheio, o abatido e o outro lado', async () => {
      const { data } = await service.list('user-1', { page: 1, limit: 20 } as any);

      expect(data[0]).toMatchObject({
        amount: 100, offsetAmount: 30, refundRole: 'original', refundOf: [],
        refundedBy: [{ id: 't2', description: 'ESTORNO LOJA', date: new Date('2026-05-12'), amount: 30 }],
      });
    });

    it('não mostra o outro lado de um lançamento de outra pessoa da família', async () => {
      const scope = { requesterId: 'user-2', mode: 'family', sharedOwnerIds: ['user-1'], includeOwn: true };
      const { data } = await service.list(scope as any, { page: 1, limit: 20 } as any);

      expect(data[0]).toMatchObject({ offsetAmount: 30, refundRole: 'original', refundOf: [], refundedBy: [] });
    });
  });

  it('ordena pelo campo e direcao escolhidos', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20, sort: 'amount', order: 'asc' } as any);

    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].orderBy)
      .toEqual([{ amount: 'asc' }, { transactionDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]);
  });

  it('sem ordenacao escolhida, mantem data e criacao da mais recente', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20 } as any);

    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].orderBy).toEqual([{ transactionDate: 'desc' }, { createdAt: 'desc' }]);
  });

  it('a busca escapa % e _ para casarem literalmente (TX-08)', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20, search: '50%_off' } as any);

    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where.description).toEqual({ contains: '50\\%\\_off', mode: 'insensitive' });
  });

  it('na visão por fatura, o mês é o da fatura vinculada (vencimento) e não o da compra', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20, month: 10, year: 2026, view: 'invoice' } as any);

    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    const range = { gte: new Date(Date.UTC(2026, 9, 1)), lte: new Date(Date.UTC(2026, 9, 31, 23, 59, 59, 999)) };
    // Com fatura vinculada vale o vencimento dela; sem fatura, o mes de cobranca informado.
    expect(where.AND).toEqual([invoiceMonth(range)]);
    expect(where.transactionDate).toBeUndefined();
  });

  it('com periodo de varios meses, filtra do 1o dia do mes inicial ao ultimo dia do mes final', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20, month: 1, year: 2026, end_month: 3, end_year: 2026 } as any);

    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where.AND).toEqual([months(2026, 1, 2026, 3)]);
  });

  it('na visão por fatura, o periodo de varios meses vale para o vencimento da fatura', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20, month: 11, year: 2025, end_month: 2, end_year: 2026, view: 'invoice' } as any);

    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    const range = { gte: new Date(Date.UTC(2025, 10, 1)), lte: new Date(Date.UTC(2026, 1, 28, 23, 59, 59, 999)) };
    expect(where.AND).toEqual([invoiceMonth(range)]);
    expect(where.transactionDate).toBeUndefined();
  });

  it('na visão por fatura preserva o OR do escopo familiar (a fatura entra por AND)', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
    const scope = { mode: 'family', requesterId: 'user-1', includeOwn: true, sharedOwnerIds: ['user-2'] } as any;

    await service.list(scope, { page: 1, limit: 20, month: 10, year: 2026, view: 'invoice' } as any);

    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where.OR).toHaveLength(2);
    expect(where.AND).toHaveLength(1);
  });

  it('aplica filtro só por ano quando mês ausente', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20, year: 2026 } as any);

    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where.AND).toEqual([months(2026, 1, 2026, 12)]);
  });

  it('não aplica filtro de data quando sem ano', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
    await service.list('user-1', { page: 1, limit: 20 } as any);
    const { where } = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0];
    expect(where.transactionDate).toBeUndefined();
    expect(where.AND).toBeUndefined();
  });

  it('aplica filtro por account_id e inclui account', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20, account_id: 'acc-1' } as any);

    const call = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0];
    expect(call.where.accountId).toBe('acc-1');
    expect(call.include.account).toEqual({
      select: { id: true, name: true, type: true, closingDay: true, dueDay: true, closeDate: true, dueDate: true },
    });
  });
  it('por padrao inclui as fora dos totais; include_excluded=false traz so as que contam', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20 } as any);
    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where.excludedFromTotals).toBeUndefined();

    await service.list('user-1', { page: 1, limit: 20, include_excluded: 'false' } as any);
    expect((prisma.transaction.findMany as jest.Mock).mock.calls[1][0].where.excludedFromTotals).toBe(false);
  });
});

describe('TransactionService.getAnalytics', () => {
  it('mapeia campos e converte amount', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { id: 't1', description: 'X', amount: '12.30', type: 'expense', category: null, subCategory: null, transactionDate: new Date(), status: 'confirmed' },
    ]);
    const result = await service.getAnalytics('user-1');
    expect(result.data[0]).toMatchObject({ id: 't1', amount: 12.3, type: 'expense' });
  });
});

describe('TransactionService.stats', () => {
  it('calcula income, expenses, balance e burn rate', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { amount: '1000', type: 'income', status: 'confirmed' },
      { amount: '300', type: 'expense', status: 'confirmed' },
    ]);
    const result = await service.stats('user-1');
    expect(result.income_cents).toBe(100000);
    expect(result.expenses_cents).toBe(30000);
    expect(result.balance_cents).toBe(70000);
    const now = new Date();
    expect(result.burn_rate.daily_avg_cents).toBe(Math.round((300 / now.getDate()) * 100));
  });

  it('sem mês informado, filtra exatamente o mês atual (nada de meses futuros nos totais de hoje)', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    const now = new Date();

    await service.stats('user-1');

    const { where } = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0];
    expect(where.AND).toEqual([months(now.getFullYear(), now.getMonth() + 1)]);
  });

  it('mês fechado: filtra o intervalo do mês pedido e o ritmo de gasto usa o mês inteiro', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { amount: '5000', type: 'income', status: 'confirmed' },
      { amount: '280', type: 'expense', status: 'confirmed' },
    ]);

    // Fevereiro de 2026 tem 28 dias: R$ 280 / 28 = R$ 10 por dia, e a projeção é o próprio total.
    const result = await service.stats('user-1', 2, 2026);

    const { where } = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0];
    expect(where.AND).toEqual([months(2026, 2)]);
    expect(result).toMatchObject({ income_cents: 500000, expenses_cents: 28000, balance_cents: 472000 });
    expect(result.burn_rate).toEqual({ daily_avg_cents: 1000, projected_month_cents: 28000 });
  });

  it('continua excluindo o que está fora dos totais (transferências, pagamento de fatura)', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

    await service.stats('user-1', 2, 2026);

    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where).toMatchObject({ excludedFromTotals: false });
  });

  it('mês futuro: não divide por zero nem produz NaN', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '100', type: 'expense', status: 'confirmed' }]);
    const next = new Date().getFullYear() + 1;

    const result = await service.stats('user-1', 1, next);

    expect(Number.isFinite(result.burn_rate.daily_avg_cents)).toBe(true);
    expect(Number.isFinite(result.burn_rate.projected_month_cents)).toBe(true);
  });
});

describe('TransactionService.summary', () => {
  it('soma por tipo e gera categoryBreakdown com receitas e despesas ordenado, com fallback Outros', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { amount: '100', type: 'expense', category: { name: 'Alimentação' } },
      { amount: '40', type: 'expense', category: null },
      { amount: '500', type: 'income', category: null },
      { amount: '1200', type: 'income', category: { name: 'Receitas' } },
    ]);
    const result = await service.summary('user-1', { year: 2026, month: 5 } as any);
    expect(result.totalExpenses).toBe(140);
    expect(result.totalIncome).toBe(1700);
    expect(result.balance).toBe(1560);
    expect(result.categoryBreakdown).toEqual([
      { name: 'Receitas', total: 1200, income: 1200, expense: 0 },
      { name: 'Outros', total: 540, income: 500, expense: 40 },
      { name: 'Alimentação', total: 100, income: 0, expense: 100 },
    ]);
  });

  it('compra estornada conta só o que sobrou; na visão por fatura vale o valor cheio', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { amount: '100', offsetAmount: '30', type: 'expense', category: { name: 'Compras' } },
      { amount: '30', offsetAmount: '30', type: 'income', category: { name: 'Compras' } },
    ]);

    expect(await service.summary('user-1', { year: 2026, month: 5 } as any))
      .toMatchObject({ totalExpenses: 70, totalIncome: 0, categoryBreakdown: [{ name: 'Compras', total: 70, income: 0, expense: 70 }] });
    expect(await service.summary('user-1', { year: 2026, month: 5, view: 'invoice' } as any))
      .toMatchObject({ totalExpenses: 100, totalIncome: 30, invoiceTotal: 70 });
  });

  it('na visão por fatura devolve o total da fatura: despesas menos créditos e estornos', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { amount: '15747.71', type: 'expense', category: null },
      { amount: '5454.10', type: 'income', category: null },
    ]);
    const result = await service.summary('user-1', { year: 2026, month: 10, view: 'invoice' } as any);
    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where.AND).toHaveLength(1);
    expect(result.invoiceTotal).toBe(10293.61);
  });

  describe('total do banco na visão por fatura (com um cartão e um mês)', () => {
    const rows = [
      { amount: '3968.73', type: 'expense', category: null },
      { amount: '101.00', type: 'income', category: null },
    ];
    const filters = { year: 2026, month: 9, account_id: 'card-1', view: 'invoice' } as any;

    beforeEach(() => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(rows);
      (prisma.creditCardBill.findMany as jest.Mock).mockReset();
    });

    it('vale na visão padrão, sem pedir view, com um cartão e um mês', async () => {
      (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([{ totalAmount: '5058.50' }]);

      const result = await service.summary('user-1', { year: 2026, month: 9, account_id: 'card-1' } as any);

      expect(result).toMatchObject({ invoiceTotal: 3867.73, invoiceBankTotal: 5058.5, invoiceDifference: 1190.77 });
    });

    it.each([
      ['compra estornada só na fatura seguinte', [{ amount: '1000', offsetAmount: '200', type: 'expense', category: null }], '1000', { totalExpenses: 800, invoiceTotal: 1000 }],
      ['fatura que recebeu o crédito', [
        { amount: '500', offsetAmount: '0', type: 'expense', category: null }, { amount: '200', offsetAmount: '200', type: 'income', category: null },
      ], '300', { totalExpenses: 500, totalIncome: 0, invoiceTotal: 300 }],
    ])('estorno abatido na visão padrão, %s: os totais ficam líquidos e a fatura fecha pelo valor cheio', async (_name, data, bank, expected) => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(data);
      (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([{ totalAmount: bank }]);

      const result = await service.summary('user-1', { year: 2026, month: 9, account_id: 'card-1' } as any);

      expect(result).toMatchObject({ ...expected, invoiceBankTotal: Number(bank) });
      expect(result).not.toHaveProperty('invoiceDifference');
    });

    it('não acusa diferença quando o banco não desconta o crédito (cashback): o total é o das compras', async () => {
      (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([{ totalAmount: '3968.73' }]);

      const result = await service.summary('user-1', filters);

      expect(result).not.toHaveProperty('invoiceDifference');
    });

    it.each([
      ['tipo', { type: 'expense' }],
      ['categoria', { category_id: 'cat-1' }],
      ['busca', { search: 'uber' }],
      ['data da compra', { view: 'purchase' }],
    ])('não compara com o banco uma lista filtrada por %s', async (_name, extra) => {
      (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([{ totalAmount: '5058.50' }]);

      const result = await service.summary('user-1', { year: 2026, month: 9, account_id: 'card-1', ...extra } as any);

      expect(result).not.toHaveProperty('invoiceBankTotal');
      expect(result).not.toHaveProperty('invoiceDifference');
    });

    it('devolve o total do banco e a diferença quando as transações não fecham a fatura', async () => {
      (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([{ totalAmount: '5058.50' }]);

      const result = await service.summary('user-1', filters);

      expect(result).toMatchObject({ invoiceTotal: 3867.73, invoiceBankTotal: 5058.5, invoiceDifference: 1190.77 });
      const query = (prisma.creditCardBill.findMany as jest.Mock).mock.calls[0][0];
      // Vencimento no mês escolhido e só contas visíveis para quem consulta.
      expect(query.where).toMatchObject({ accountId: 'card-1', account: { userId: 'user-1' } });
      expect(query.where.dueDate.gte).toEqual(new Date(Date.UTC(2026, 8, 1)));
    });

    it('não devolve diferença quando as transações fecham a fatura (centavos)', async () => {
      (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([{ totalAmount: '3867.73' }]);

      const result = await service.summary('user-1', filters);

      expect(result).toMatchObject({ invoiceTotal: 3867.73, invoiceBankTotal: 3867.73 });
      expect(result).not.toHaveProperty('invoiceDifference');
    });

    it('sem fatura registrada para o mês, só devolve o total pelas transações', async () => {
      (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.summary('user-1', filters);

      expect(result).toEqual(expect.objectContaining({ invoiceTotal: 3867.73 }));
      expect(result).not.toHaveProperty('invoiceBankTotal');
    });

    it('com periodo de varios meses, soma as faturas que vencem em qualquer mes do periodo', async () => {
      (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([
        { totalAmount: '1000.00', dueDate: new Date(Date.UTC(2026, 6, 10)) },
        { totalAmount: '1000.00', dueDate: new Date(Date.UTC(2026, 7, 10)) },
        { totalAmount: '1867.73', dueDate: new Date(Date.UTC(2026, 8, 10)) },
      ]);

      const result = await service.summary('user-1', { ...filters, month: 7, end_month: 9, end_year: 2026 });

      const query = (prisma.creditCardBill.findMany as jest.Mock).mock.calls[0][0];
      expect(query.where.dueDate).toEqual({ gte: new Date(Date.UTC(2026, 6, 1)), lte: new Date(Date.UTC(2026, 8, 30, 23, 59, 59, 999)) });
      expect(result).toMatchObject({ invoiceTotal: 3867.73, invoiceBankTotal: 3867.73 });
    });

    it('com periodo de varios meses e fatura so em parte dos meses, nao compara com o banco (evita diferenca falsa)', async () => {
      // Jul a set: so ha fatura de agosto e setembro; as compras de julho entram sem fatura do banco.
      (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([
        { totalAmount: '1000.00', dueDate: new Date(Date.UTC(2026, 7, 10)) },
        { totalAmount: '2000.00', dueDate: new Date(Date.UTC(2026, 8, 10)) },
      ]);

      const result = await service.summary('user-1', { ...filters, month: 7, end_month: 9, end_year: 2026 });

      expect(result).toEqual(expect.objectContaining({ invoiceTotal: 3867.73 }));
      expect(result).not.toHaveProperty('invoiceBankTotal');
      expect(result).not.toHaveProperty('invoiceDifference');
    });

    it('sem cartão ou sem mês escolhido, nem consulta as faturas', async () => {
      await service.summary('user-1', { year: 2026, month: 9, view: 'invoice' } as any);
      await service.summary('user-1', { year: 2026, account_id: 'card-1', view: 'invoice' } as any);

      expect(prisma.creditCardBill.findMany).not.toHaveBeenCalled();
    });
  });

  it('com periodo de varios meses, a fila "a revisar" e os totais seguem o mesmo intervalo', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.summary('user-1', { month: 1, year: 2026, end_month: 3, end_year: 2026 } as any);

    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where.AND).toEqual([months(2026, 1, 2026, 3)]);
    expect((prisma.transaction.count as jest.Mock).mock.calls[0][0].where.AND).toEqual([months(2026, 1, 2026, 3)]);
  });

  it('na visão padrão não devolve invoiceTotal', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    const result = await service.summary('user-1', { year: 2026, month: 10 } as any);
    expect(result).not.toHaveProperty('invoiceTotal');
  });

  it('aplica filtro só por ano', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    await service.summary('user-1', { year: 2026 } as any);
    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where.AND).toEqual([months(2026, 1, 2026, 12)]);
  });
});

describe('TransactionService: mês de competência nas consultas', () => {
  const findWhere = () => (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
  const november = { page: 1, limit: 20, month: 11, year: 2026 };

  beforeEach(() => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
  });

  it('view=reference é o mesmo que omitir a visão', async () => {
    await service.list('user-1', { ...november, view: 'reference' } as any);

    expect(findWhere().AND).toEqual([months(2026, 11)]);
    expect(findWhere().transactionDate).toBeUndefined();
  });

  it('view=purchase conta o mês pela data da compra', async () => {
    await service.list('user-1', { ...november, view: 'purchase' } as any);

    expect(findWhere().transactionDate).toEqual({ gte: new Date(Date.UTC(2026, 10, 1)), lte: new Date(Date.UTC(2026, 10, 30, 23, 59, 59, 999)) });
    expect(findWhere().AND).toBeUndefined();
  });

  it('preserva o OR do escopo familiar na lista e nas estatísticas', async () => {
    const scope = { mode: 'family', requesterId: 'user-1', includeOwn: true, sharedOwnerIds: ['user-2'] } as any;

    await service.list(scope, november as any);
    await service.stats(scope, 11, 2026);

    for (const [{ where }] of (prisma.transaction.findMany as jest.Mock).mock.calls) {
      expect(where.OR).toEqual([{ userId: 'user-1' }, { userId: { in: ['user-2'] }, account: { sharedWithFamily: true } }]);
      expect(where.AND).toEqual([months(2026, 11)]);
    }
  });

  describe('invoiceDueDate na lista', () => {
    const cycleAccount = { id: 'card-1', name: 'Roxinho', type: 'credit_card', closingDay: 25, dueDay: 5, closeDate: null, dueDate: null };
    const row = (overrides: Record<string, unknown>) => ({
      id: 't1', amount: '10', transactionDate: new Date('2026-11-29'), billingDate: new Date('2026-11-29'),
      billingMonth: new Date('2027-01-01'), source: 'open_finance', bill: null, account: cycleAccount, ...overrides,
    });
    const first = async (overrides: Record<string, unknown>) => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([row(overrides)]);
      return (await service.list('user-1', november as any)).data[0] as any;
    };

    it('usa o vencimento da fatura vinculada', async () => {
      expect((await first({ bill: { dueDate: new Date('2027-01-07') } })).invoiceDueDate).toEqual(new Date('2027-01-07'));
    });

    it('sem fatura, calcula pelo mês da fatura e pelo ciclo, nunca pelo billingDate do banco', async () => {
      expect((await first({})).invoiceDueDate).toEqual(new Date('2027-01-05'));
    });

    it('mês ajustado à mão vale mais que a fatura vinculada', async () => {
      const item = await first({ bill: { dueDate: new Date('2027-01-07') }, billingMonth: new Date('2027-02-01'), billingMonthLockedAt: new Date() });

      expect(item.invoiceDueDate).toEqual(new Date('2027-02-05'));
    });

    it('na exportação, o vencimento da linha ajustada é o do mês escolhido', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        row({ billingMonth: new Date('2027-02-01'), billingMonthLockedAt: new Date() }),
        row({}),
      ]);

      const { rows } = await service.exportRows('user-1', november as any);

      expect(rows.map((exported) => exported.billingDate)).toEqual([new Date('2027-02-05'), new Date('2026-11-29')]);
    });

    it('sem mês da fatura ou sem ciclo, não há vencimento', async () => {
      expect((await first({ billingMonth: null })).invoiceDueDate).toBeNull();
      expect((await first({ account: { ...cycleAccount, closingDay: null, dueDay: null } })).invoiceDueDate).toBeNull();
      expect((await first({ account: null })).invoiceDueDate).toBeNull();
    });

    it('não expõe a fatura nem os dados do ciclo da conta', async () => {
      const item = await first({ bill: { dueDate: new Date('2027-01-07') } });

      expect(item).not.toHaveProperty('bill');
      expect(item.account).toEqual({ id: 'card-1', name: 'Roxinho', type: 'credit_card' });
    });
  });
});

describe('TransactionService.create', () => {
  const body = {
    description: 'Compra', amount: 50, type: 'expense',
    transactionDate: '2026-05-10', status: 'confirmed',
  };

  describe('conta conectada ao banco (TX-06)', () => {
    it('confere a conta informada e cria quando ela aceita lancamento manual', async () => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.transaction.create as jest.Mock).mockResolvedValue({ amount: 50, transactionDate: new Date('2026-05-10') });

      await service.create('user-1', { ...body, accountId: 'acc-manual' } as any);

      expect(assertManualEntries).toHaveBeenCalledWith('user-1', ['acc-manual']);
      expect(prisma.transaction.create).toHaveBeenCalledTimes(1);
    });

    it('recusa com 409 e nao grava nada em conta conectada', async () => {
      getFeatureLimit.mockResolvedValue(null);
      assertManualEntries.mockRejectedValue(connectedRefusal());

      await expect(service.create('user-1', { ...body, accountId: 'acc-banco' } as any)).rejects.toMatchObject({
        statusCode: 409,
        message: CONNECTED_ACCOUNT_MANUAL_ENTRY_MESSAGE,
      });
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });
  });

  describe('data da fatura em cartao manual com ciclo', () => {
    const cardBody = { ...body, transactionDate: '2026-11-11', accountId: 'card-1' };

    beforeEach(() => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.transaction.create as jest.Mock).mockResolvedValue({ amount: 50, transactionDate: new Date('2026-11-11') });
    });

    it('sem billingDate, calcula pela fatura: compra depois do fechamento vence no mes seguinte', async () => {
      cardAccounts({ closingDay: 10, dueDay: 17 });

      await service.create('user-1', cardBody as any);

      expect((prisma.transaction.create as jest.Mock).mock.calls[0][0].data.billingDate).toEqual(new Date('2026-12-17'));
      expect((prisma.account.findMany as jest.Mock).mock.calls[0][0].where).toMatchObject({ id: { in: ['card-1'] }, userId: 'user-1' });
    });

    it('com billingDate explicito (parcela), respeita o informado', async () => {
      cardAccounts({ closingDay: 10, dueDay: 17 });

      await service.create('user-1', { ...cardBody, billingDate: '2027-02-17' } as any);

      expect((prisma.transaction.create as jest.Mock).mock.calls[0][0].data.billingDate).toEqual(new Date('2027-02-17'));
    });

    it('cartao sem ciclo, conta comum ou conta de outra pessoa: billingDate = data da compra e sem billingMonth', async () => {
      for (const rows of [
        [{ id: 'card-1', type: 'credit_card', closingDay: null, dueDay: null }],
        [{ id: 'card-1', type: 'checking', closingDay: 10, dueDay: 17 }],
        [],
      ]) {
        (prisma.transaction.create as jest.Mock).mockClear();
        (prisma.account.findMany as jest.Mock).mockResolvedValue(rows);

        await service.create('user-1', cardBody as any);

        expect((prisma.transaction.create as jest.Mock).mock.calls[0][0].data).toMatchObject({
          billingDate: new Date('2026-11-11'),
          billingMonth: null,
        });
      }
    });

    it('sem conta, nem consulta a conta', async () => {
      await service.create('user-1', { ...body, accountId: undefined } as any);

      expect(prisma.account.findMany).not.toHaveBeenCalled();
    });
  });

  describe('mês da fatura (billingMonth)', () => {
    const create = () => prisma.transaction.create as jest.Mock;
    const stored = () => create().mock.calls[0][0].data;
    const purchase = { ...body, transactionDate: '2026-11-29', accountId: 'card-1' };

    beforeEach(() => {
      getFeatureLimit.mockResolvedValue(null);
      create().mockResolvedValue({ amount: 50, transactionDate: new Date('2026-11-29') });
      cardAccounts({ closingDay: 25, dueDay: 5 });
    });

    it.each([
      ['sem billingDate', {}],
      ['com billingDate igual à compra', { billingDate: '2026-11-29' }],
    ])('29/11 com ciclo 25/5 %s entra em dezembro e vence em 05/01', async (_name, extra) => {
      await service.create('user-1', { ...purchase, ...extra } as any);

      expect(stored()).toMatchObject({
        transactionDate: new Date('2026-11-29'),
        billingMonth: new Date('2027-01-01'),
        billingDate: new Date('2027-01-05'),
      });
    });

    it('cartão conectado sem ciclo da pessoa usa as datas do banco', async () => {
      cardAccounts({ closeDate: new Date('2026-11-25'), dueDate: new Date('2026-12-05') });

      await service.create('user-1', purchase as any);

      expect(stored().billingMonth).toEqual(new Date('2027-01-01'));
    });

    it('estorno segue a mesma regra pela própria data', async () => {
      await service.create('user-1', { ...purchase, type: 'income', transactionDate: '2026-12-02' } as any);

      expect(stored()).toMatchObject({ billingMonth: new Date('2027-01-01'), billingDate: new Date('2027-01-05') });
    });

    it('o alerta de orçamento recebe o mês da fatura: 29/11 consome dezembro', async () => {
      await service.create('user-1', purchase as any);

      expect(mockCheckCreate.mock.calls[0][1]).toMatchObject({
        transactionDate: new Date('2026-11-29'),
        billingMonth: new Date('2027-01-01'),
      });
    });

    describe('na edição', () => {
      const update = () => prisma.transaction.update as jest.Mock;
      const edited = () => update().mock.calls[0][0].data;
      const existing = {
        id: 't1', source: 'manual', externalId: null, accountId: 'card-1', transactionDate: new Date('2026-11-10'),
        billingDate: new Date('2026-12-05'), billingMonth: new Date('2026-11-01'),
      };

      beforeEach(() => {
        (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(existing);
        update().mockResolvedValue({ id: 't1', amount: '20', transactionDate: new Date() });
      });

      it('o alerta usa o mês novo quando a data muda e o gravado quando não muda', async () => {
        await service.update('t1', 'user-1', { transactionDate: '2026-11-29' } as any);
        await service.update('t1', 'user-1', { amount: 30 } as any);

        expect(mockCheckUpdate.mock.calls.map(([, input]) => input.billingMonth)).toEqual([
          new Date('2027-01-01'),
          new Date('2026-11-01'),
        ]);
      });

      it('mudar a data recalcula o mês e o vencimento', async () => {
        await service.update('t1', 'user-1', { transactionDate: '2026-11-29' } as any);

        expect(edited()).toMatchObject({ billingMonth: new Date('2027-01-01'), billingDate: new Date('2027-01-05') });
      });

      it('mudar a data reenviando o vencimento antigo também recalcula', async () => {
        await service.update('t1', 'user-1', { transactionDate: '2026-11-29', billingDate: '2026-12-05' } as any);

        expect(edited()).toMatchObject({ billingMonth: new Date('2027-01-01'), billingDate: new Date('2027-01-05') });
      });

      it('mudar só o vencimento muda o mês', async () => {
        await service.update('t1', 'user-1', { billingDate: '2027-02-05' } as any);

        expect(edited()).toMatchObject({ billingMonth: new Date('2027-02-01'), billingDate: new Date('2027-02-05') });
      });

      it('trocar para outro cartão usa o ciclo dele', async () => {
        cardAccounts({ id: 'card-2', closingDay: 5, dueDay: 12 });

        await service.update('t1', 'user-1', { accountId: 'card-2' } as any);

        expect(edited()).toMatchObject({ billingMonth: new Date('2026-12-01'), billingDate: new Date('2026-12-12') });
      });

      it.each([
        ['conta comum', 'checking-1'],
        ['nenhuma conta', null],
      ])('trocar para %s zera o mês da fatura', async (_name, accountId) => {
        cardAccounts({ id: 'checking-1', type: 'checking' });

        await service.update('t1', 'user-1', { accountId } as any);

        expect(edited()).toMatchObject({ billingMonth: null, billingDate: new Date('2026-11-10') });
      });

      it('com fatura vinculada na mesma conta, o mês é o dela', async () => {
        (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ ...existing, bill: { dueDate: new Date('2026-12-05') } });

        await service.update('t1', 'user-1', { transactionDate: '2026-11-29' } as any);

        expect(edited().billingMonth).toEqual(new Date('2026-12-01'));
      });

      it('sem mudar data, conta ou vencimento, não mexe no mês', async () => {
        await service.update('t1', 'user-1', { description: 'Novo', billingDate: '2026-12-05' } as any);

        expect(edited().billingMonth).toBeUndefined();
        expect(edited().billingDate).toBeUndefined();
      });

      describe('mês da fatura ajustado à mão', () => {
        const locked = { ...existing, billingMonth: new Date('2027-01-01'), billingMonthLockedAt: new Date('2026-12-01') };
        const current = (row: Record<string, unknown>) => (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(row);

        beforeEach(() => {
          cardAccounts({ closingDay: 25, dueDay: 5 });
          (prisma.account.findFirst as jest.Mock).mockResolvedValue({ type: 'credit_card' });
        });

        it('fixa o mês escolhido e não toca no vencimento', async () => {
          await service.update('t1', 'user-1', { billingMonth: '2026-11' } as any);

          expect(edited()).toMatchObject({ billingMonth: new Date('2026-11-01'), billingMonthLockedAt: expect.any(Date) });
          expect(edited().billingDate).toBeUndefined();
          expect(mockCheckUpdate.mock.calls[0][1].billingMonth).toEqual(new Date('2026-11-01'));
        });

        it('vale em transação de conta conectada', async () => {
          current({ ...existing, source: 'open_finance' });

          await service.update('t1', 'user-1', { billingMonth: '2027-02', amount: 999 } as any);

          expect(edited()).toMatchObject({ billingMonth: new Date('2027-02-01'), billingMonthLockedAt: expect.any(Date) });
          expect(edited().amount).toBeUndefined();
        });

        it.each([
          ['conta que não é cartão', { type: 'checking' }],
          ['sem conta', null],
        ])('recusa com 400: %s', async (_name, account) => {
          (prisma.account.findFirst as jest.Mock).mockResolvedValue(account);

          await expect(service.update('t1', 'user-1', { billingMonth: '2027-02' } as any))
            .rejects.toMatchObject({ statusCode: 400 });
          expect(update()).not.toHaveBeenCalled();
        });

        it('mudar a data recalcula o vencimento e mantém o mês ajustado', async () => {
          current(locked);

          await service.update('t1', 'user-1', { transactionDate: '2026-11-12' } as any);

          expect(edited().billingDate).toEqual(new Date('2026-12-05'));
          expect(edited().billingMonth).toBeUndefined();
          expect(edited().billingMonthLockedAt).toBeUndefined();
          expect(mockCheckUpdate.mock.calls[0][1].billingMonth).toEqual(new Date('2027-01-01'));
        });

        it('trocar a conta apaga o ajuste e calcula pelo cartão novo', async () => {
          current(locked);
          cardAccounts({ id: 'card-2', closingDay: 5, dueDay: 12 });

          await service.update('t1', 'user-1', { accountId: 'card-2' } as any);

          expect(edited()).toMatchObject({ billingMonth: new Date('2026-12-01'), billingMonthLockedAt: null });
        });

        it.each([
          ['pelo fechamento do cartão', {}, '2026-12-01'],
          ['pela fatura do banco', { bill: { dueDate: new Date('2027-02-05') } }, '2027-02-01'],
          ['pelo vencimento importado', { billingDate: new Date('2027-03-05') }, '2027-03-01'],
          ['pela parcela', { installmentNumber: 3, billingDate: new Date('2026-11-10'), recurring: { startDate: new Date('2026-09-10'), totalInstallments: 6 } }, '2026-12-01'],
        ])('null volta ao automático %s', async (_name, extra, month) => {
          current({ ...locked, ...extra });

          await service.update('t1', 'user-1', { billingMonth: null } as any);

          expect(edited()).toMatchObject({ billingMonth: new Date(month), billingMonthLockedAt: null });
        });
      });
    });

    describe('em lote', () => {
      const rows = () => (prisma.transaction.createManyAndReturn as jest.Mock).mock.calls[0][0].data;
      const line = { ...body, categoryId: 'cat-alim', subCategoryId: 'sub-mercado', accountId: 'card-1' };

      it('carrega o ciclo uma vez e separa vencimento informado, repetido e ausente', async () => {
        (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);

        await service.bulk('user-1', [
          { ...line, transactionDate: '2026-11-29', billingDate: '2027-02-01' },
          { ...line, transactionDate: '2026-11-29', billingDate: '2026-11-29' },
          { ...line, transactionDate: '2026-11-24' },
        ] as any);

        expect(mockCheckInserted).toHaveBeenCalledWith('user-1', ['a', 'b', 'c']);
        expect(rows().map((row: any) => [row.billingMonth.toISOString().slice(0, 10), row.billingDate.toISOString().slice(0, 10)])).toEqual([
          ['2027-02-01', '2027-02-01'],
          ['2027-01-01', '2027-01-05'],
          ['2026-12-01', '2026-12-05'],
        ]);
        expect(prisma.account.findMany).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('retorna limitReached quando atinge limite do plano', async () => {
    getFeatureLimit.mockResolvedValue(2);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(2);
    const result = await service.create('user-1', body as any);
    expect(result).toMatchObject({ limitReached: true, current: 2, limit: 2 });
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  // Cada mes tem a sua cota: lancar com data antiga conta no mes dela, nao no corrente.
  it('conta a cota no mes da data da transacao', async () => {
    getFeatureLimit.mockResolvedValue(2);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(2);

    await service.create('user-1', body as any);

    expect((prisma.transaction.count as jest.Mock).mock.calls[0][0].where.transactionDate).toEqual({
      gte: new Date(Date.UTC(2026, 4, 1)),
      lt: new Date(Date.UTC(2026, 5, 1)),
    });
  });

  it('o limite do mês não conta as pontas de transferência (movimento entre contas não é "transação")', async () => {
    getFeatureLimit.mockResolvedValue(50);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date('2026-05-10') });

    await service.create('user-1', body as any);

    expect((prisma.transaction.count as jest.Mock).mock.calls[0][0].where).toMatchObject({ userId: 'user-1', transferGroupId: null });
  });

  it('cria quando sem limite definido e usa categoryId/subCategoryId válidos', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date('2026-05-10') });
    const result = await service.create('user-1', { ...body, categoryId: 'cat-alim', subCategoryId: 'sub-mercado' } as any);
    expect(createArgs()).toMatchObject({ categoryId: 'cat-alim', subCategoryId: 'sub-mercado' });
    expect(result).toMatchObject({ amount: 50 });
  });

  it('resolve categoria por nome e subcategoria via subByParentAndName', async () => {
    getFeatureLimit.mockResolvedValue(undefined);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date() });
    await service.create('user-1', { ...body, category: 'Alimentação', subCategory: 'Mercado' } as any);
    expect(createArgs()).toMatchObject({ categoryId: 'cat-alim', subCategoryId: 'sub-mercado' });
  });

  it('resolve categoria a partir do nome da subcategoria quando categoria ausente', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date() });
    await service.create('user-1', { ...body, subCategory: 'Mercado' } as any);
    expect(createArgs()).toMatchObject({ categoryId: 'cat-alim', subCategoryId: 'sub-mercado' });
  });

  it('aplica fallback Outros quando categoria informada não existe', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date() });
    await service.create('user-1', { ...body, category: 'Inexistente' } as any);
    expect(createArgs()).toMatchObject({ categoryId: 'cat-outros', subCategoryId: 'sub-naoclass' });
  });

  it('o fallback aceita o nome antigo "Outros/Não Classificado" em banco sem a migration de revisão', async () => {
    getFeatureLimit.mockResolvedValue(null);
    mockFindAll.mockResolvedValue(CATEGORIES.map((c) => (c.id === 'sub-naoclass' ? { ...c, name: 'Outros/Não Classificado' } : c)));
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date() });
    await service.create('user-1', { ...body, category: 'Inexistente' } as any);
    expect(createArgs()).toMatchObject({ categoryId: 'cat-outros', subCategoryId: 'sub-naoclass' });
  });

  describe('categoria inexistente ou de outra raiz (TX-03)', () => {
    beforeEach(() => getFeatureLimit.mockResolvedValue(null));

    it('subCategoryId cujo pai não é a categoria informada: 400, sem gravar', async () => {
      await expect(
        service.create('user-1', { ...body, categoryId: 'cat-alim', subCategoryId: 'sub-naoclass' } as any),
      ).rejects.toMatchObject({ statusCode: 400, message: 'A subcategoria não pertence à categoria escolhida.' });
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('categoryId que não existe (ou é de outro usuário): 400, sem gravar', async () => {
      await expect(
        service.create('user-1', { ...body, categoryId: 'cat-de-outro', subCategoryId: 'sub-mercado' } as any),
      ).rejects.toMatchObject({ statusCode: 400, message: 'Categoria informada não encontrada.' });
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('subCategoryId que não existe: 400', async () => {
      await expect(
        service.create('user-1', { ...body, categoryId: 'cat-alim', subCategoryId: 'sub-fantasma' } as any),
      ).rejects.toMatchObject({ statusCode: 400, message: 'Categoria informada não encontrada.' });
    });

    it('subCategoryId que é uma categoria raiz (sem pai): 400', async () => {
      await expect(
        service.create('user-1', { ...body, categoryId: 'cat-alim', subCategoryId: 'cat-outros' } as any),
      ).rejects.toMatchObject({ statusCode: 400 });
    });
  });

  it('usa billingDate quando informado', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date() });
    await service.create('user-1', { ...body, billingDate: '2026-06-01' } as any);
    expect(createArgs().billingDate).toEqual(new Date('2026-06-01'));
  });

  it('grava accountId quando informado', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date() });
    await service.create('user-1', { ...body, categoryId: 'cat-alim', subCategoryId: 'sub-mercado', accountId: 'acc-1' } as any);
    expect(createArgs()).toMatchObject({ accountId: 'acc-1' });
  });

  it('checa orçamento estourado antes de persistir a transação', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date() });
    await service.create('user-1', { ...body, categoryId: 'cat-alim', subCategoryId: 'sub-mercado', billingDate: '2026-06-01' } as any);

    // O orcamento e do mes da compra (10/05), mesmo com a fatura so em junho.
    expect(mockCheckCreate).toHaveBeenCalledWith('user-1', {
      categoryId: 'cat-alim',
      transactionDate: new Date('2026-05-10'),
      billingMonth: null,
      amount: 50,
      type: 'expense',
    });
  });
});

describe('TransactionService.bulk', () => {
  const tx = {
    description: 'Item', amount: 10, type: 'expense',
    transactionDate: '2026-05-10', status: 'confirmed', accountId: 'acc-1',
    categoryId: 'cat-alim', subCategoryId: 'sub-mercado',
  };

  describe('conta conectada ao banco (TX-06)', () => {
    it('recusa o lote inteiro com 409 quando alguma linha aponta para conta conectada', async () => {
      getFeatureLimit.mockResolvedValue(null);
      assertManualEntries.mockRejectedValue(connectedRefusal());

      await expect(service.bulk('user-1', [tx, { ...tx, accountId: 'acc-banco' }] as any)).rejects.toMatchObject({ statusCode: 409 });

      expect(assertManualEntries).toHaveBeenCalledWith('user-1', ['acc-1', 'acc-banco']);
      expect(prisma.transaction.createManyAndReturn).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  it('retorna limitReached quando remaining <= 0', async () => {
    getFeatureLimit.mockResolvedValue(1);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(1);
    const result = await service.bulk('user-1', [tx] as any);
    expect(result).toMatchObject({ limitReached: true });
    expect((result as any).remaining).toBeUndefined();
  });

  it('retorna limitReached com remaining quando lote excede saldo', async () => {
    getFeatureLimit.mockResolvedValue(5);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(4);
    const result = await service.bulk('user-1', [tx, tx] as any);
    expect(result).toMatchObject({ limitReached: true, remaining: 1 });
  });

  // Um extrato de 3 meses nao pode ser recusado por "excede o saldo" quando cada mes cabe na sua cota.
  it('confere a cota mes a mes: itens de meses diferentes nao somam entre si', async () => {
    getFeatureLimit.mockResolvedValue(5);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(4);
    const items = [tx, { ...tx, transactionDate: '2026-04-10' }, { ...tx, transactionDate: '2026-03-10' }];
    (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }, { id: 't-2' }, { id: 't-3' }]);

    const result = await service.bulk('user-1', items as any);

    expect(result).not.toMatchObject({ limitReached: true });
    const months = (prisma.transaction.count as jest.Mock).mock.calls.map((c) => c[0].where.transactionDate.gte.toISOString());
    expect(months.sort()).toEqual([
      '2026-03-01T00:00:00.000Z',
      '2026-04-01T00:00:00.000Z',
      '2026-05-01T00:00:00.000Z',
    ]);
  });

  it('recusa o lote quando UM dos meses estoura a cota, dizendo quanto cabe nele', async () => {
    getFeatureLimit.mockResolvedValue(5);
    (prisma.transaction.count as jest.Mock).mockImplementation(({ where }: any) =>
      Promise.resolve(where.transactionDate.gte.getUTCMonth() === 4 ? 4 : 0),
    );

    const result = await service.bulk('user-1', [tx, tx, { ...tx, transactionDate: '2026-04-10' }] as any);

    expect(result).toMatchObject({ limitReached: true, current: 4, limit: 5, remaining: 1 });
  });

  it('retorna validationError quando falta par categoria/subcategoria', async () => {
    getFeatureLimit.mockResolvedValue(null);
    const result = await service.bulk('user-1', [{ ...tx, categoryId: undefined, subCategoryId: undefined, category: undefined, subCategory: undefined }] as any);
    expect(result).toMatchObject({ validationError: true, index: 0 });
    expect(prisma.transaction.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('cria em lote quando válido e usa importedFileId fornecido', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }]);
    const result = await service.bulk('user-1', [tx] as any, 'file-1');
    const rows = (prisma.transaction.createManyAndReturn as jest.Mock).mock.calls[0][0].data;
    expect(rows[0]).toMatchObject({ importedFileId: 'file-1', categoryId: 'cat-alim', accountId: 'acc-1' });
    expect(result).toEqual({ count: 1 });
  });

  describe('parcelas de fatura importada', () => {
    const invoiceLine = { ...tx, description: 'ALIANCA AMERICA ID03/09', transactionDate: '2025-01-02', billingDate: '2025-05-01' };

    it('grava a parcela no mes da fatura e guarda numero e total', async () => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }, { id: 't-2' }]);

      await service.bulk('user-1', [invoiceLine, { ...tx, description: 'MERCADO', transactionDate: '2025-04-10', billingDate: '2025-05-01' }] as any);

      const rows = (prisma.transaction.createManyAndReturn as jest.Mock).mock.calls[0][0].data;
      expect(rows[0]).toMatchObject({
        transactionDate: new Date('2025-04-24'),
        billingDate: new Date('2025-05-01'),
        installmentNumber: 3,
        installmentsTotal: 9,
      });
      expect(rows[1]).toMatchObject({ transactionDate: new Date('2025-04-10'), installmentNumber: null, installmentsTotal: null });
    });

    it('sem data de cobranca a linha segue como veio (nao e fatura)', async () => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }]);

      await service.bulk('user-1', [{ ...invoiceLine, billingDate: undefined }] as any);

      const rows = (prisma.transaction.createManyAndReturn as jest.Mock).mock.calls[0][0].data;
      expect(rows[0]).toMatchObject({ transactionDate: new Date('2025-01-02'), installmentNumber: null });
    });

    it('a cota do plano conta pelo mes em que a parcela fica (abril), nao pelo da compra (janeiro)', async () => {
      getFeatureLimit.mockResolvedValue(5);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }]);

      await service.bulk('user-1', [invoiceLine] as any);

      const months = (prisma.transaction.count as jest.Mock).mock.calls.map((c) => c[0].where.transactionDate.gte.toISOString());
      expect(months).toEqual(['2025-04-01T00:00:00.000Z']);
    });
  });

  describe('importedFileId de outro usuario (IMP-08)', () => {
    beforeEach(() => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.importedFile.count as jest.Mock).mockResolvedValue(0);
    });

    it('importedFileId do lote que nao e do usuario: 400, sem gravar nada', async () => {
      await expect(service.bulk('user-1', [tx] as any, 'file-de-outro')).rejects.toMatchObject({
        statusCode: 400,
        message: 'Arquivo importado não encontrado.',
      });

      expect((prisma.importedFile.count as jest.Mock).mock.calls[0][0].where).toEqual({ id: { in: ['file-de-outro'] }, userId: 'user-1' });
      expect(prisma.transaction.createManyAndReturn).not.toHaveBeenCalled();
    });

    it('importedFileId dentro de uma linha tambem e conferido', async () => {
      await expect(
        service.bulk('user-1', [{ ...tx, importedFileId: 'file-de-outro' }] as any),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.transaction.createManyAndReturn).not.toHaveBeenCalled();
    });

    it('sem importedFileId nao consulta nada', async () => {
      (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }]);

      await service.bulk('user-1', [tx] as any);

      expect(prisma.importedFile.count).not.toHaveBeenCalled();
    });
  });

  describe('com o registro do arquivo (importedFile): tudo ou nada', () => {
    const importedFile = { fileName: 'fatura.pdf', fileType: 'pdf', bank: 'Conta', totalAmount: 20, referenceMonth: 5, referenceYear: 2026 };
    const txClient = { importedFile: { create: jest.fn() }, transaction: { createManyAndReturn: jest.fn() } };

    beforeEach(() => {
      getFeatureLimit.mockResolvedValue(null);
      txClient.importedFile.create.mockResolvedValue({ id: 'file-new' });
      txClient.transaction.createManyAndReturn.mockResolvedValue([{ id: 't-1' }, { id: 't-2' }]);
      (prisma.$transaction as jest.Mock).mockImplementation(async (fn: (client: typeof txClient) => unknown) => fn(txClient));
    });

    it('cria o arquivo e as transações no mesmo $transaction e devolve o id do arquivo', async () => {
      const result = await service.bulk('user-1', [tx, tx] as any, undefined, importedFile);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(txClient.importedFile.create.mock.calls[0][0].data).toMatchObject({
        userId: 'user-1', fileName: 'fatura.pdf', fileType: 'pdf', bank: 'Conta', transactionsCount: 2,
        referenceMonth: 5, referenceYear: 2026, status: 'completed',
      });
      const rows = txClient.transaction.createManyAndReturn.mock.calls[0][0].data;
      expect(rows.map((row: any) => row.importedFileId)).toEqual(['file-new', 'file-new']);
      expect(prisma.importedFile.create).not.toHaveBeenCalled();
      expect(prisma.transaction.createManyAndReturn).not.toHaveBeenCalled();
      expect(result).toEqual({ count: 2, importedFileId: 'file-new' });
    });

    it('se gravar as transações falhar, o erro sobe e nada fica no histórico (a transação desfaz o arquivo)', async () => {
      txClient.transaction.createManyAndReturn.mockRejectedValue(new Error('boom'));

      await expect(service.bulk('user-1', [tx, tx] as any, undefined, importedFile)).rejects.toThrow('boom');
      expect(prisma.importedFile.create).not.toHaveBeenCalled();
    });

    it('roda a detecção de transferências depois de gravar, fora do $transaction (IMP-02)', async () => {
      await service.bulk('user-1', [tx, tx] as any, undefined, importedFile);

      expect(detectForUser).toHaveBeenCalledTimes(1);
      expect(detectForUser.mock.calls[0][0]).toBe('user-1');
      // So pares com uma ponta nas linhas recem-gravadas: o resto do historico nao e remarcado.
      expect(detectForUser.mock.calls[0][1]).toMatchObject({ apply: true, transactionIds: ['t-1', 't-2'] });
      expect(txClient.transaction.createManyAndReturn.mock.calls[0][0].select).toEqual({ id: true });
      expect(detectForUser.mock.invocationCallOrder[0]).toBeGreaterThan(txClient.transaction.createManyAndReturn.mock.invocationCallOrder[0]);
    });

    it('lote recusado (cota ou validação) não cria o arquivo', async () => {
      getFeatureLimit.mockResolvedValue(1);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(1);
      expect(await service.bulk('user-1', [tx] as any, undefined, importedFile)).toMatchObject({ limitReached: true });

      getFeatureLimit.mockResolvedValue(null);
      const invalid = { ...tx, categoryId: undefined, subCategoryId: undefined, category: undefined, subCategory: undefined };
      expect(await service.bulk('user-1', [invalid] as any, undefined, importedFile)).toMatchObject({ validationError: true });

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(detectForUser).not.toHaveBeenCalled();
    });
  });

  describe('detecção de transferências depois do lote (IMP-02)', () => {
    const log = { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() };

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date('2026-11-21T12:00:00Z'), doNotFake: ['nextTick', 'setImmediate'] });
      getFeatureLimit.mockResolvedValue(null);
      (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }]);
    });

    afterEach(() => jest.useRealTimers());

    it('lote sem arquivo também roda a detecção, com a janela padrão para lançamentos recentes', async () => {
      await service.bulk('user-1', [{ ...tx, transactionDate: '2026-11-20' }] as any, undefined, undefined, log);

      expect(detectForUser).toHaveBeenCalledWith('user-1', { sinceDays: AUTO_DETECTION_WINDOW_DAYS, apply: true, transactionIds: ['t-1'] });
      expect((prisma.transaction.createManyAndReturn as jest.Mock).mock.calls[0][0].select).toEqual({ id: true });
      expect(detectForUser.mock.invocationCallOrder[0]).toBeGreaterThan((prisma.transaction.createManyAndReturn as jest.Mock).mock.invocationCallOrder[0]);
    });

    it('extrato antigo alarga a janela até a data mais antiga do lote', async () => {
      await service.bulk('user-1', [
        { ...tx, transactionDate: '2026-11-01' },
        { ...tx, transactionDate: '2026-06-15' },
      ] as any, undefined, undefined, log);

      // 2026-06-15 -> 2026-11-21: 159 dias (+1 de folga para a data inteira entrar).
      expect(detectForUser).toHaveBeenCalledWith('user-1', { sinceDays: 160, apply: true, transactionIds: ['t-1'] });
    });

    it('a janela tem teto, mesmo com lançamento muito antigo', async () => {
      await service.bulk('user-1', [{ ...tx, transactionDate: '2019-01-01' }] as any, undefined, undefined, log);

      expect(detectForUser).toHaveBeenCalledWith('user-1', { sinceDays: 400, apply: true, transactionIds: ['t-1'] });
    });

    it('falha da detecção não derruba a importação e loga sem dados pessoais', async () => {
      detectForUser.mockRejectedValue(new Error('Maria 10,00'));

      const result = await service.bulk('user-1', [tx] as any, undefined, undefined, log);

      expect(result).toEqual({ count: 1 });
      expect(log.warn).toHaveBeenCalled();
      expect(JSON.stringify(log.warn.mock.calls)).not.toContain('Maria');
    });

    it('lote recusado pela cota não roda a detecção', async () => {
      getFeatureLimit.mockResolvedValue(1);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(1);

      await service.bulk('user-1', [tx] as any, undefined, undefined, log);

      expect(detectForUser).not.toHaveBeenCalled();
    });
  });

  it('liga estornos, depois transferências, e confere o orçamento das linhas gravadas por último', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }]);
    const detectRefunds = refundService.detectForUser as jest.Mock;
    await service.bulk('user-1', [tx] as any);

    expect(detectRefunds).toHaveBeenCalledWith('user-1', expect.objectContaining({ apply: true, transactionIds: ['t-1'] }));
    expect(mockCheckInserted).toHaveBeenCalledWith('user-1', ['t-1']);
    const order = [detectRefunds, detectForUser, mockCheckInserted].map((fn) => fn.mock.invocationCallOrder.at(-1) as number);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('falha ao ligar estornos ou ao alertar não derruba a importação', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }]);
    (refundService.detectForUser as jest.Mock).mockRejectedValueOnce(new Error('boom'));
    mockCheckInserted.mockRejectedValueOnce(new Error('boom'));

    await expect(service.bulk('user-1', [tx] as any)).resolves.toEqual({ count: 1 });
  });
});

describe('TransactionService.update', () => {
  describe('troca de conta para uma conectada ao banco (TX-06)', () => {
    const existing = { id: 't1', source: 'manual', accountId: 'acc-1', transactionDate: new Date('2026-11-05') };

    beforeEach(() => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(existing);
      (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '20', transactionDate: new Date() });
    });

    it('recusa com 409 e nao grava quando a nova conta e conectada', async () => {
      assertManualEntries.mockRejectedValue(connectedRefusal());

      await expect(service.update('t1', 'user-1', { accountId: 'acc-banco' } as any)).rejects.toMatchObject({ statusCode: 409 });

      expect(assertManualEntries).toHaveBeenCalledWith('user-1', ['acc-banco']);
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });

    it('nao confere quando a conta nao muda (o hub reenvia a conta em toda edicao; lancamento antigo segue editavel)', async () => {
      await service.update('t1', 'user-1', { accountId: 'acc-1', description: 'Novo nome' } as any);

      expect(assertManualEntries).not.toHaveBeenCalled();
      expect(prisma.transaction.update).toHaveBeenCalledTimes(1);
    });

    it('nao confere quando a conta e removida (accountId nulo)', async () => {
      await service.update('t1', 'user-1', { accountId: null } as any);

      expect(assertManualEntries).not.toHaveBeenCalled();
      expect(prisma.transaction.update).toHaveBeenCalledTimes(1);
    });

    it('nao confere ao editar so a descricao', async () => {
      await service.update('t1', 'user-1', { description: 'x' } as any);

      expect(assertManualEntries).not.toHaveBeenCalled();
    });

    it('trocar para uma conta manual segue permitido', async () => {
      await service.update('t1', 'user-1', { accountId: 'acc-2' } as any);

      expect(assertManualEntries).toHaveBeenCalledWith('user-1', ['acc-2']);
      expect(prisma.transaction.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('data da fatura ao editar a data da compra', () => {
    const existing = { id: 't1', source: 'manual', accountId: 'card-1', transactionDate: new Date('2026-11-05') };
    const update = () => (prisma.transaction.update as jest.Mock);

    beforeEach(() => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(existing);
      update().mockResolvedValue({ id: 't1', amount: '20', transactionDate: new Date() });
    });

    it('mudar a data de uma compra no cartao com ciclo recalcula a fatura', async () => {
      cardAccounts({ closingDay: 10, dueDay: 17 });

      await service.update('t1', 'user-1', { transactionDate: '2026-11-12' } as any);

      expect(update().mock.calls[0][0].data.billingDate).toEqual(new Date('2026-12-17'));
    });

    it('sem ciclo, a fatura acompanha a data da compra', async () => {
      (prisma.account.findMany as jest.Mock).mockResolvedValue([]);

      await service.update('t1', 'user-1', { transactionDate: '2026-11-12' } as any);

      expect(update().mock.calls[0][0].data.billingDate).toEqual(new Date('2026-11-12'));
    });

    it('billingDate informado vence o calculo', async () => {
      await service.update('t1', 'user-1', { transactionDate: '2026-11-12', billingDate: '2027-01-17' } as any);

      expect(update().mock.calls[0][0].data.billingDate).toEqual(new Date('2027-01-17'));
    });

    // O hub reenvia data e conta em toda edicao; sem comparar com o que ja esta gravado, corrigir so a
    // descricao de uma linha importada trocava o billingDate (dia 1 da fatura) pela data da compra (TX-05).
    it('reenviar a mesma data e a mesma conta nao recalcula a fatura (TX-05)', async () => {
      cardAccounts({ closingDay: 10, dueDay: 17 });

      await service.update('t1', 'user-1', { description: 'Novo', transactionDate: '2026-11-05', accountId: 'card-1' } as any);

      expect(update().mock.calls[0][0].data.billingDate).toBeUndefined();
      expect(prisma.account.findMany).not.toHaveBeenCalled();
    });

    it('reenviar conta nula quando o lancamento ja nao tem conta tambem nao recalcula (TX-05)', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ ...existing, accountId: null });

      await service.update('t1', 'user-1', { description: 'Novo', transactionDate: '2026-11-05', accountId: null } as any);

      expect(update().mock.calls[0][0].data.billingDate).toBeUndefined();
    });

    it('trocar so a conta recalcula a fatura pela data que ja estava gravada', async () => {
      cardAccounts({ id: 'card-2', closingDay: 10, dueDay: 17 });

      await service.update('t1', 'user-1', { transactionDate: '2026-11-05', accountId: 'card-2' } as any);

      expect(update().mock.calls[0][0].data.billingDate).toEqual(new Date('2026-11-17'));
    });

    it('editar so a descricao nao mexe na fatura (nem consulta a conta)', async () => {
      await service.update('t1', 'user-1', { description: 'Novo' } as any);

      expect(update().mock.calls[0][0].data.billingDate).toBeUndefined();
      expect(prisma.account.findMany).not.toHaveBeenCalled();
    });

    it('transacao conectada ao banco nao recalcula', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ ...existing, source: 'open_finance' });

      await service.update('t1', 'user-1', { transactionDate: '2026-11-12', categoryId: 'cat-alim' } as any);

      expect(update().mock.calls[0][0].data.billingDate).toBeUndefined();
    });
  });

  it('ponta de transferência não pode ser editada: as duas andam juntas', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', source: 'manual', transferGroupId: 'g1' });

    expect(await service.update('t1', 'user-1', { amount: 10 } as any)).toEqual({ transferLocked: true });
    expect(prisma.transaction.update).not.toHaveBeenCalled();
  });

  it('retorna notFound quando transação inexistente', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(null);
    expect(await service.update('t1', 'user-1', {} as any)).toEqual({ notFound: true });
  });

  describe('categoria inexistente ou de outra raiz (TX-03)', () => {
    beforeEach(() => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', categoryId: 'cat-alim', subCategoryId: 'sub-mercado' });
      (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '20', transactionDate: new Date() });
    });

    it('categoria que não existe: 400 e a categoria atual é preservada (nada é gravado)', async () => {
      await expect(
        service.update('t1', 'user-1', { categoryId: 'cat-de-outro', subCategoryId: 'sub-fantasma' } as any),
      ).rejects.toMatchObject({ statusCode: 400, message: 'Categoria informada não encontrada.' });
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });

    it('subcategoria de outra raiz: 400', async () => {
      await expect(
        service.update('t1', 'user-1', { categoryId: 'cat-alim', subCategoryId: 'sub-naoclass' } as any),
      ).rejects.toMatchObject({ statusCode: 400, message: 'A subcategoria não pertence à categoria escolhida.' });
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });

    it('null explícito continua limpando a categoria (é uma escolha do usuário, não um id desconhecido)', async () => {
      await service.update('t1', 'user-1', { categoryId: null, subCategoryId: null } as any);

      const data = (prisma.transaction.update as jest.Mock).mock.calls[0][0].data;
      expect(data).toMatchObject({ categoryId: null, subCategoryId: null });
    });
  });

  it('atualiza sem recalcular categoria quando não enviada', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1' });
    (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '20', transactionDate: new Date() });
    await service.update('t1', 'user-1', { description: 'Novo' } as any);
    expect(mockFindAll).not.toHaveBeenCalled();
    const data = (prisma.transaction.update as jest.Mock).mock.calls[0][0].data;
    expect(data.categoryId).toBeUndefined();
  });

  it('grava accountId ao atualizar', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', transactionDate: new Date('2026-05-10') });
    (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '20', transactionDate: new Date() });
    await service.update('t1', 'user-1', { accountId: 'acc-2' } as any);
    const call = (prisma.transaction.update as jest.Mock).mock.calls[0][0];
    expect(call.data.accountId).toBe('acc-2');
    expect(call.include.account).toEqual({ select: { id: true, name: true, type: true } });
  });

  it('recalcula categoria quando categoryId enviado e converte datas', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', transactionDate: new Date('2026-05-01') });
    (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '20', transactionDate: new Date() });
    const result = await service.update('t1', 'user-1', { categoryId: 'cat-alim', subCategoryId: 'sub-mercado', transactionDate: '2026-05-10', billingDate: '2026-05-11' } as any);
    expect(mockFindAll).toHaveBeenCalled();
    const data = (prisma.transaction.update as jest.Mock).mock.calls[0][0].data;
    expect(data).toMatchObject({ categoryId: 'cat-alim', subCategoryId: 'sub-mercado' });
    expect(data.transactionDate).toEqual(new Date('2026-05-10'));
    expect(data.billingDate).toEqual(new Date('2026-05-11'));
    expect(result).toMatchObject({ amount: 20 });
  });

  it('checa orçamento estourado com valores resolvidos (categoria/valor novos, resto herdado)', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      id: 't1',
      categoryId: 'cat-outros',
      transactionDate: new Date('2026-05-01'),
      billingDate: new Date('2026-06-01'),
      amount: '30',
      type: 'expense',
    });
    (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '80', transactionDate: new Date() });

    await service.update('t1', 'user-1', { categoryId: 'cat-alim', subCategoryId: 'sub-mercado', amount: 80 } as any);

    expect(mockCheckUpdate).toHaveBeenCalledWith(
      'user-1',
      { categoryId: 'cat-alim', transactionDate: new Date('2026-05-01'), billingMonth: null, amount: 80, type: 'expense' },
      't1',
    );
  });

  it.each([
    ['mantém o abatimento', { amount: 700 }, 100],
    ['valor abaixo do abatido desfaz o estorno', { amount: 550 }, 550],
    ['trocar o tipo desfaz o estorno', { type: 'income' }, 600],
  ])('orçamento de linha estornada: %s', async (_name, patch, amount) => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      id: 't1', categoryId: 'cat-outros', transactionDate: new Date('2026-05-01'), billingDate: new Date('2026-05-01'),
      amount: '600', offsetAmount: '600', type: 'expense',
    });
    (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '1', transactionDate: new Date() });

    await service.update('t1', 'user-1', patch as any);

    expect(mockCheckUpdate).toHaveBeenCalledWith('user-1', expect.objectContaining({ amount }), 't1');
  });

  it('herda categoria/valor/data existentes quando não enviados na atualização', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      id: 't1',
      categoryId: 'cat-outros',
      transactionDate: new Date('2026-05-01'),
      billingDate: new Date('2026-06-01'),
      amount: '30',
      type: 'expense',
    });
    (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '30', transactionDate: new Date() });

    await service.update('t1', 'user-1', { description: 'Novo' } as any);

    expect(mockCheckUpdate).toHaveBeenCalledWith(
      'user-1',
      { categoryId: 'cat-outros', transactionDate: new Date('2026-05-01'), billingMonth: null, amount: 30, type: 'expense' },
      't1',
    );
  });
});

describe('TransactionService.delete', () => {
  it('retorna notFound quando inexistente', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(null);
    expect(await service.delete('t1', 'user-1')).toEqual({ notFound: true });
  });

  it('excluir uma ponta da transferência exclui as duas, só do próprio usuário', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', source: 'manual', transferGroupId: 'g1' });
    (prisma.transaction.deleteMany as jest.Mock).mockResolvedValue({ count: 2 });

    expect(await service.delete('t1', 'user-1')).toEqual({ ok: true });
    expect(prisma.transaction.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1', transferGroupId: 'g1' } });
    expect(prisma.transaction.delete).not.toHaveBeenCalled();
  });

  it('excluir uma ponta de um aporte em meta desfaz o aporte inteiro: as duas pontas e a contribuição, só do próprio usuário', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      id: 't1', source: 'manual', transferGroupId: 'g1', goalContributionId: 'c1',
    });
    (prisma.$transaction as jest.Mock).mockImplementation(async (ops: Array<Promise<unknown>>) => Promise.all(ops));
    (prisma.transaction.deleteMany as jest.Mock).mockResolvedValue({ count: 2 });
    (prisma.goalContribution.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });

    expect(await service.delete('t1', 'user-1')).toEqual({ ok: true });

    expect(prisma.transaction.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1', goalContributionId: 'c1' } });
    expect(prisma.goalContribution.deleteMany).toHaveBeenCalledWith({ where: { id: 'c1', userId: 'user-1' } });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.transaction.delete).not.toHaveBeenCalled();
  });

  it('excluir a ponta de um aporte que concluiu a meta reavalia a meta com o valor do aporte removido (PLAN-01)', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      id: 't1', source: 'manual', transferGroupId: 'g1', goalContributionId: 'c1',
    });
    (prisma.goalContribution.findFirst as jest.Mock).mockResolvedValue({ goalId: 'goal-1', amount: '100' });
    (prisma.$transaction as jest.Mock).mockImplementation(async (ops: Array<Promise<unknown>>) => Promise.all(ops));
    (prisma.transaction.deleteMany as jest.Mock).mockResolvedValue({ count: 2 });
    (prisma.goalContribution.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });

    expect(await service.delete('t1', 'user-1')).toEqual({ ok: true });

    expect(prisma.goalContribution.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', userId: 'user-1' },
      select: { goalId: true, amount: true },
    });
    expect(goalService.reopenIfBelowTarget).toHaveBeenCalledWith('user-1', 'goal-1', 100);
  });

  it('excluir a ponta de um aporte de investimento desfaz o movimento inteiro (posição e pontas)', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      id: 't1', source: 'manual', transferGroupId: 'g1', investmentMovementId: 'm1',
    });
    deleteInvestmentMovement.mockResolvedValue({ ok: true });

    expect(await service.delete('t1', 'user-1')).toEqual({ ok: true });

    expect(deleteInvestmentMovement).toHaveBeenCalledWith('user-1', 'm1');
    expect(prisma.transaction.deleteMany).not.toHaveBeenCalled();
    expect(prisma.transaction.delete).not.toHaveBeenCalled();
  });

  it('excluir a ponta de um movimento que não pode ser desfeito devolve conflict e não apaga nada', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      id: 't1', source: 'manual', transferGroupId: 'g1', investmentMovementId: 'm1',
    });
    deleteInvestmentMovement.mockResolvedValue({ conflict: true });

    expect(await service.delete('t1', 'user-1')).toEqual({ conflict: true });
    expect(prisma.transaction.deleteMany).not.toHaveBeenCalled();
  });

  it('ponta cujo movimento já não existe é apagada como transferência solta', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      id: 't1', source: 'manual', transferGroupId: 'g1', investmentMovementId: 'm1',
    });
    deleteInvestmentMovement.mockResolvedValue({ notFound: true });
    (prisma.transaction.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });

    expect(await service.delete('t1', 'user-1')).toEqual({ ok: true });
    expect(prisma.transaction.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1', transferGroupId: 'g1' } });
  });

  it('delete de transação com pairedTransactionId chama unflagPair antes de apagar', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', source: 'manual', pairedTransactionId: 't2' });
    (prisma.transaction.delete as jest.Mock).mockResolvedValue({});

    expect(await service.delete('t1', 'user-1')).toEqual({ ok: true });

    expect(unflagPair).toHaveBeenCalledWith('user-1', 't1');
    expect(unflagPair.mock.invocationCallOrder[0]).toBeLessThan((prisma.transaction.delete as jest.Mock).mock.invocationCallOrder[0]);
  });

  it('delete sem pairedTransactionId não chama unflagPair', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', source: 'manual', pairedTransactionId: null });
    (prisma.transaction.delete as jest.Mock).mockResolvedValue({});

    await service.delete('t1', 'user-1');

    expect(unflagPair).not.toHaveBeenCalled();
  });

  it('solta antes de apagar quem apontava para a linha, mesmo sem ponteiro de volta', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', source: 'manual', pairedTransactionId: null, excludedFromTotals: true });
    (prisma.transaction.delete as jest.Mock).mockResolvedValue({});
    const release = transferDetectionService.releasePartners as jest.Mock;

    await service.delete('t1', 'user-1');

    expect(release).toHaveBeenCalledWith('user-1', ['t1']);
    expect(release.mock.invocationCallOrder[0]).toBeLessThan((prisma.transaction.delete as jest.Mock).mock.invocationCallOrder[0]);
  });

  it('unflagPair que falha aborta o delete', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', source: 'manual', pairedTransactionId: 't2' });
    unflagPair.mockRejectedValue(new Error('db'));

    await expect(service.delete('t1', 'user-1')).rejects.toThrow('db');
    expect(prisma.transaction.delete).not.toHaveBeenCalled();
  });

  it('deleta e retorna ok', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1' });
    (prisma.transaction.delete as jest.Mock).mockResolvedValue({});
    expect(await service.delete('t1', 'user-1')).toEqual({ ok: true });
    expect(prisma.transaction.delete).toHaveBeenCalledWith({ where: { id: 't1' } });
  });
});

describe('TransactionService.processUpload', () => {
  const buffer = Buffer.from('x');
  const log = { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() };

  const ai = (over: Record<string, unknown> = {}) => ({
    categoryId: 'cat-alim', subCategoryId: 'sub-mercado', categoryName: 'Alimentação', subCategoryName: 'Mercado',
    confidence: 0.9, source: 'ai', ...over,
  });

  beforeEach(() => {
    (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
    (prisma.importedFile.update as jest.Mock).mockResolvedValue({});
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1' });
  });

  it('usa parser determinístico e cria transações categorizadas (status completed)', async () => {
    mockParse.mockResolvedValue([{ rawDescription: 'Mercado', rawAmount: 5000, date: '2026-05-10', type: 'expense' }]);
    categorize.mockResolvedValue([ai()]);

    const result = await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(aiExtract).not.toHaveBeenCalled();
    expect(result.uploaded).toHaveLength(1);
    expect(result.uploaded[0]).toMatchObject({ transactionId: 't1', suggestedCategory: 'Alimentação' });
    expect((prisma.importedFile.update as jest.Mock).mock.calls[0][0].data.status).toBe('completed');
  });

  it('processUpload chama detectForUser ao terminar', async () => {
    mockParse.mockResolvedValue([{ rawDescription: 'Mercado', rawAmount: 5000, date: '2026-05-10', type: 'expense' }]);
    categorize.mockResolvedValue([ai()]);

    await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(detectForUser).toHaveBeenCalledWith('user-1', { sinceDays: AUTO_DETECTION_WINDOW_DAYS, apply: true });
    expect(detectForUser.mock.invocationCallOrder[0]).toBeGreaterThan((prisma.importedFile.update as jest.Mock).mock.invocationCallOrder[0]);
  });

  it('falha da detecção não derruba o upload (loga sem dados pessoais)', async () => {
    mockParse.mockResolvedValue([{ rawDescription: 'Mercado', rawAmount: 5000, date: '2026-05-10', type: 'expense' }]);
    categorize.mockResolvedValue([ai()]);
    detectForUser.mockRejectedValue(new Error('Maria 10,00'));

    const result = await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(result.uploaded).toHaveLength(1);
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain('Maria');
  });

  it('grava chave do estabelecimento, origem e confiança da categoria', async () => {
    mockParse.mockResolvedValue([{ rawDescription: 'PAG*Mercado Luz 01/03', rawAmount: 5000, date: '2026-05-10', type: 'expense' }]);
    categorize.mockResolvedValue([ai({ confidence: 0.62 })]);

    await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(createArgs()).toMatchObject({
      merchantKey: 'mercado luz', categorySource: 'ai', categoryConfidence: 0.62, categoryId: 'cat-alim',
    });
  });

  it('regra do usuário chega com origem rule e não grava origem quando não houve categorização', async () => {
    mockParse.mockResolvedValue([
      { rawDescription: 'Padaria', rawAmount: 800, date: '2026-05-10', type: 'expense' },
      { rawDescription: 'Loja Y', rawAmount: 900, date: '2026-05-10', type: 'expense' },
    ]);
    categorize.mockResolvedValue([
      ai({ source: 'rule', confidence: 1 }),
      { categoryName: 'Outros', subCategoryName: 'Não Classificado', confidence: 0, source: null },
    ]);

    await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    const rows = (prisma.transaction.create as jest.Mock).mock.calls.map(([args]) => args.data);
    expect(rows[0]).toMatchObject({ categorySource: 'rule', categoryConfidence: 1 });
    expect(rows[1]).toMatchObject({ categorySource: null, categoryConfidence: null, categoryId: 'cat-outros', subCategoryId: 'sub-naoclass' });
  });

  it('cai para IA quando parser falha e usa NOOP log por padrão', async () => {
    mockParse.mockRejectedValue(new Error('parse fail'));
    extractText.mockResolvedValue('texto extraido');
    aiExtract.mockResolvedValue([{ description: 'Loja', amount: 30, date: '2026-05-10' }]);
    categorize.mockResolvedValue([ai({ confidence: 0.5 })]);

    const result = await service.processUpload('user-1', buffer, 'application/pdf', 'a.pdf');

    expect(extractText).toHaveBeenCalled();
    expect(aiExtract).toHaveBeenCalledWith('user-1', 'texto extraido');
    expect(result.uploaded).toHaveLength(1);
  });

  it('marca status failed quando todas as inserções falham por categoria ausente', async () => {
    mockParse.mockResolvedValue([{ rawDescription: 'X', rawAmount: 100, date: '2026-05-10', type: 'expense' }]);
    categorize.mockResolvedValue([{ categoryName: undefined, confidence: 0.1, source: 'ai' }]);

    const result = await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(result.uploaded).toHaveLength(0);
    expect(prisma.transaction.create).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalled();
    expect((prisma.importedFile.update as jest.Mock).mock.calls[0][0].data.status).toBe('failed');
  });

  it('marca status partial quando parte das inserções falha', async () => {
    mockParse.mockResolvedValue([
      { rawDescription: 'A', rawAmount: 100, date: '2026-05-10', type: 'expense' },
      { rawDescription: 'B', rawAmount: 200, date: '2026-05-11', type: 'expense' },
    ]);
    categorize.mockResolvedValue([ai(), { categoryName: undefined, confidence: 0.2, source: 'ai' }]);

    const result = await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(result.uploaded).toHaveLength(1);
    expect((prisma.importedFile.update as jest.Mock).mock.calls[0][0].data.status).toBe('partial');
  });

  function createdTypes(): string[] {
    return (prisma.transaction.create as jest.Mock).mock.calls.map(([args]) => args.data.type);
  }

  it('repassa o type do parser ao categorizador e grava despesa como expense (bug 5)', async () => {
    mockParse.mockResolvedValue([
      { rawDescription: 'Posto Shell', rawAmount: 15000, date: '2026-09-11', type: 'expense' },
      { rawDescription: 'Estorno', rawAmount: 2000, date: '2026-09-12', type: 'income' },
    ]);
    categorize.mockResolvedValue([ai(), ai()]);

    await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(categorize).toHaveBeenCalledWith(
      'user-1',
      [
        { description: 'Posto Shell', amount: 15000, date: '2026-09-11', type: 'expense' },
        { description: 'Estorno', amount: 2000, date: '2026-09-12', type: 'income' },
      ],
      CATEGORIES,
    );
    expect(createdTypes()).toEqual(['expense', 'income']);
  });

  it('no fallback por IA deriva o type do sinal e envia o valor absoluto em centavos (bug 5)', async () => {
    mockParse.mockResolvedValue([]);
    extractText.mockResolvedValue('texto extraido');
    aiExtract.mockResolvedValue([
      { description: 'Loja', amount: -30.5, date: '2026-05-10' },
      { description: 'Pix recebido', amount: 100, date: '2026-05-11' },
    ]);
    categorize.mockResolvedValue([ai(), ai()]);

    await service.processUpload('user-1', buffer, 'application/pdf', 'a.pdf', log);

    expect(categorize).toHaveBeenCalledWith(
      'user-1',
      [
        { description: 'Loja', amount: 3050, date: '2026-05-10', type: 'expense' },
        { description: 'Pix recebido', amount: 10000, date: '2026-05-11', type: 'income' },
      ],
      CATEGORIES,
    );
    expect(createdTypes()).toEqual(['expense', 'income']);
  });
});

describe('TransactionService - aprendizado de categoria', () => {
  const body = {
    description: 'Mercado Luz 01/03', amount: 50, type: 'expense', transactionDate: '2026-05-10', status: 'confirmed',
    categoryId: 'cat-alim', subCategoryId: 'sub-mercado',
  };

  it('create: grava chave e origem user, sem aprender', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date() });

    await service.create('user-1', body as any);

    expect(createArgs()).toMatchObject({ merchantKey: 'mercado luz', categorySource: 'user' });
    expect(learn).not.toHaveBeenCalled();
  });

  describe('update', () => {
    const existing = { id: 't1', userId: 'user-1', description: 'Mercado Luz', type: 'expense', source: 'manual' };
    const updated = { id: 't1', amount: '20', transactionDate: new Date(), description: 'Mercado Luz', type: 'expense', merchantKey: 'mercado luz' };

    beforeEach(() => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(existing);
      (prisma.transaction.update as jest.Mock).mockResolvedValue(updated);
    });

    it('trocar a categoria grava origem user, aprende a regra e devolve quantas semelhantes restam', async () => {
      learn.mockResolvedValue({ merchantKey: 'mercado luz' });
      countSimilar.mockResolvedValue(4);

      const result = await service.update('t1', 'user-1', { categoryId: 'cat-alim', subCategoryId: 'sub-mercado' } as any);

      expect((prisma.transaction.update as jest.Mock).mock.calls[0][0].data).toMatchObject({
        categorySource: 'user', categoryConfidence: null,
      });
      expect(learn).toHaveBeenCalledWith('user-1', {
        description: 'Mercado Luz', type: 'expense', categoryId: 'cat-alim', subCategoryId: 'sub-mercado',
      });
      expect(countSimilar).toHaveBeenCalledWith('user-1', 'mercado luz', 'expense', 't1', { categoryId: 'cat-alim', subCategoryId: 'sub-mercado' });
      expect(result).toMatchObject({ similarCount: 4 });
    });

    it('sem acesso ao recurso (nada aprendido) não conta semelhantes', async () => {
      learn.mockResolvedValue(null);

      const result = await service.update('t1', 'user-1', { categoryId: 'cat-alim', subCategoryId: 'sub-mercado' } as any);

      expect(countSimilar).not.toHaveBeenCalled();
      expect(result).toMatchObject({ similarCount: 0 });
    });

    it('falha no aprendizado não derruba a edição', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      learn.mockRejectedValue(new Error('db'));

      const result = await service.update('t1', 'user-1', { categoryId: 'cat-alim', subCategoryId: 'sub-mercado' } as any);

      expect(result).toMatchObject({ id: 't1', similarCount: 0 });
    });

    describe('teto da descricao na edicao (lancamento antigo com mais de 255)', () => {
      const long = 'x'.repeat(300);

      it('descricao inalterada (o hub reenvia o texto inteiro) nao e barrada pelo teto', async () => {
        (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ ...existing, description: long });

        await expect(service.update('t1', 'user-1', { description: long, amount: 12 } as any)).resolves.toBeDefined();

        expect(prisma.transaction.update).toHaveBeenCalled();
      });

      it('descricao alterada para algo acima de 255 e recusada (400)', async () => {
        (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ ...existing, description: long });

        await expect(service.update('t1', 'user-1', { description: `${long}y` } as any)).rejects.toMatchObject({
          statusCode: 400,
          message: expect.stringContaining('255'),
        });
        expect(prisma.transaction.update).not.toHaveBeenCalled();
      });

      it('lancamento normal: descricao nova acima de 255 e recusada (400)', async () => {
        await expect(service.update('t1', 'user-1', { description: long } as any)).rejects.toMatchObject({ statusCode: 400 });
      });

      it('descricao nova dentro do teto passa', async () => {
        (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ ...existing, description: long });

        await service.update('t1', 'user-1', { description: 'Curta' } as any);

        expect(prisma.transaction.update).toHaveBeenCalled();
      });
    });

    it('editar só a descrição recalcula a chave e não aprende', async () => {
      await service.update('t1', 'user-1', { description: 'PAG*Padaria 02/10' } as any);

      const data = (prisma.transaction.update as jest.Mock).mock.calls[0][0].data;
      expect(data.merchantKey).toBe('padaria');
      expect(data.categorySource).toBeUndefined();
      expect(learn).not.toHaveBeenCalled();
    });

    describe('cota mensal ao mudar de mês (BIL-04)', () => {
      const january = { ...existing, transactionDate: new Date('2027-01-10T00:00:00Z'), excludedFromTotals: false, exclusionReason: null, transferGroupId: null, externalId: null };

      beforeEach(() => {
        (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(january);
      });

      it('mover lançamento manual para um mês já na cota devolve limitReached e não grava', async () => {
        getFeatureLimit.mockResolvedValue(50);
        (prisma.transaction.count as jest.Mock).mockResolvedValue(50);

        const result = await service.update('t1', 'user-1', { transactionDate: '2026-12-15' } as any);

        expect(result).toEqual({ limitReached: true, current: 50, limit: 50, featureKey: 'transactions_per_month' });
        expect(getFeatureLimit).toHaveBeenCalledWith('user-1', 'transactions_per_month');
        const where = (prisma.transaction.count as jest.Mock).mock.calls[0][0].where;
        expect(where.transactionDate).toEqual({ gte: new Date(Date.UTC(2026, 11, 1)), lt: new Date(Date.UTC(2027, 0, 1)) });
        expect(prisma.transaction.update).not.toHaveBeenCalled();
      });

      it('mover para um mês com folga grava normalmente', async () => {
        getFeatureLimit.mockResolvedValue(50);
        (prisma.transaction.count as jest.Mock).mockResolvedValue(49);

        await service.update('t1', 'user-1', { transactionDate: '2026-12-15' } as any);

        expect(prisma.transaction.update).toHaveBeenCalled();
      });

      it('trocar o dia dentro do mesmo mês não reconta', async () => {
        getFeatureLimit.mockResolvedValue(50);

        await service.update('t1', 'user-1', { transactionDate: '2027-01-25' } as any);

        expect(getFeatureLimit).not.toHaveBeenCalled();
        expect(prisma.transaction.update).toHaveBeenCalled();
      });

      it('plano sem limite não reconta', async () => {
        getFeatureLimit.mockResolvedValue(null);

        await service.update('t1', 'user-1', { transactionDate: '2026-12-15' } as any);

        expect(prisma.transaction.count).not.toHaveBeenCalled();
        expect(prisma.transaction.update).toHaveBeenCalled();
      });

      it('linha que não conta na cota (banco desconectado: manual com externalId) não reconta ao mudar de mês', async () => {
        (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ ...january, externalId: 'pluggy-1' });
        getFeatureLimit.mockResolvedValue(50);

        await service.update('t1', 'user-1', { transactionDate: '2026-12-15' } as any);

        expect(getFeatureLimit).not.toHaveBeenCalled();
      });
    });

    describe('ajuste de saldo (BIL-04)', () => {
      const adjustment = { ...existing, excludedFromTotals: true, exclusionReason: 'balance_adjustment', transferGroupId: null, transactionDate: new Date('2027-01-10T00:00:00Z') };

      beforeEach(() => {
        (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(adjustment);
      });

      it.each([false, true])('recusa mudar excludedFromTotals para %s', async (excludedFromTotals) => {
        const result = await service.update('t1', 'user-1', { excludedFromTotals } as any);

        expect(result).toEqual({ balanceAdjustmentLocked: true });
        expect(prisma.transaction.update).not.toHaveBeenCalled();
        expect(unflagPair).not.toHaveBeenCalled();
      });

      it('outras edições do ajuste seguem permitidas', async () => {
        await service.update('t1', 'user-1', { description: 'Saldo inicial' } as any);

        expect(prisma.transaction.update).toHaveBeenCalled();
      });
    });
  });

  describe('bulk', () => {
    const tx = { ...body, accountId: 'acc-1' };

    beforeEach(() => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.transaction.createManyAndReturn as jest.Mock).mockResolvedValue([{ id: 't-1' }]);
      learnMany.mockResolvedValue([{ merchantKey: 'x' }]);
    });

    const rows = () => (prisma.transaction.createManyAndReturn as jest.Mock).mock.calls[0][0].data;

    it('sem sugestão (cliente antigo ou lançamento manual): origem user e nada aprendido', async () => {
      await service.bulk('user-1', [tx] as any);

      expect(rows()[0]).toMatchObject({ categorySource: 'user', categoryConfidence: null, merchantKey: 'mercado luz' });
      expect(learnMany).toHaveBeenCalledWith('user-1', []);
    });

    it('sugestão da IA aceita com confiança ≥ 80% mantém origem e vira regra', async () => {
      await service.bulk('user-1', [{
        ...tx, suggestedCategoryId: 'cat-alim', suggestedSubCategoryId: 'sub-mercado', categorySource: 'ai', categoryConfidence: 0.8,
      }] as any);

      expect(rows()[0]).toMatchObject({ categorySource: 'ai', categoryConfidence: 0.8 });
      expect(learnMany).toHaveBeenCalledWith('user-1', [{
        description: 'Mercado Luz 01/03', type: 'expense', categoryId: 'cat-alim', subCategoryId: 'sub-mercado',
      }]);
    });

    it('sugestão vinda de regra e aceita não é reaprendida, mesmo com confiança 100%', async () => {
      await service.bulk('user-1', [{
        ...tx, suggestedCategoryId: 'cat-alim', suggestedSubCategoryId: 'sub-mercado', categorySource: 'rule', categoryConfidence: 1,
      }] as any);

      expect(learnMany).toHaveBeenCalledWith('user-1', []);
    });

    it('sugestão da IA aceita com confiança < 80% mantém origem e não aprende', async () => {
      await service.bulk('user-1', [{
        ...tx, suggestedCategoryId: 'cat-alim', suggestedSubCategoryId: 'sub-mercado', categorySource: 'ai', categoryConfidence: 0.55,
      }] as any);

      expect(rows()[0]).toMatchObject({ categorySource: 'ai', categoryConfidence: 0.55 });
      expect(learnMany).toHaveBeenCalledWith('user-1', []);
    });

    it('escolha diferente da sugestão é correção: origem user e vira regra', async () => {
      await service.bulk('user-1', [{
        ...tx, suggestedCategoryId: 'cat-outros', suggestedSubCategoryId: 'sub-naoclass', categorySource: 'ai', categoryConfidence: 0.2,
      }] as any);

      expect(rows()[0]).toMatchObject({ categorySource: 'user', categoryConfidence: null });
      expect(learnMany).toHaveBeenCalledWith('user-1', [{
        description: 'Mercado Luz 01/03', type: 'expense', categoryId: 'cat-alim', subCategoryId: 'sub-mercado',
      }]);
    });

    it('sugestão vazia (IA fora do ar, Outros sem id) mantém origem ai e confiança baixa e não aprende', async () => {
      await service.bulk('user-1', [{
        ...tx, categoryId: 'cat-outros', subCategoryId: 'sub-naoclass',
        suggestedCategoryId: null, suggestedSubCategoryId: null, categorySource: 'ai', categoryConfidence: 0,
      }] as any);

      expect(rows()[0]).toMatchObject({ categorySource: 'ai', categoryConfidence: 0 });
      expect(learnMany).toHaveBeenCalledWith('user-1', []);
    });

    it('correções do mesmo estabelecimento no lote geram uma só regra (vale a última)', async () => {
      const corrected = { ...tx, suggestedCategoryId: 'cat-outros', suggestedSubCategoryId: 'sub-naoclass', categorySource: 'ai' };
      await service.bulk('user-1', [corrected, { ...corrected, description: 'Mercado Luz 02/03' }] as any);

      expect(learnMany).toHaveBeenCalledTimes(1);
      const sent = learnMany.mock.calls[0][1];
      expect(sent).toHaveLength(1);
      expect(sent[0].description).toBe('Mercado Luz 02/03');
    });

    it('falha ao aprender não impede o salvamento', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      learnMany.mockRejectedValue(new Error('db'));

      const result = await service.bulk('user-1', [{
        ...tx, suggestedCategoryId: 'cat-outros', suggestedSubCategoryId: 'sub-naoclass', categorySource: 'ai',
      }] as any);

      expect(result).toEqual({ count: 1 });
    });
  });

  describe('applyCategoryToSimilar', () => {
    it('notFound quando a transação não é do usuário', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(null);
      expect(await service.applyCategoryToSimilar('t1', 'user-1')).toEqual({ notFound: true });
    });

    it('noCategory quando falta categoria ou chave', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', categoryId: null, merchantKey: 'x' });
      expect(await service.applyCategoryToSimilar('t1', 'user-1')).toEqual({ noCategory: true });
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1', categoryId: 'c', merchantKey: '' });
      expect(await service.applyCategoryToSimilar('t1', 'user-1')).toEqual({ noCategory: true });
    });

    it('aplica a categoria às semelhantes do próprio usuário', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
        id: 't1', type: 'expense', categoryId: 'cat-alim', subCategoryId: 'sub-mercado', merchantKey: 'mercado luz',
      });
      applyToSimilar.mockResolvedValue(3);

      expect(await service.applyCategoryToSimilar('t1', 'user-1')).toEqual({ updated: 3 });
      expect(applyToSimilar).toHaveBeenCalledWith('user-1', 'mercado luz', 'expense', 't1', { categoryId: 'cat-alim', subCategoryId: 'sub-mercado' });
    });
  });

  describe('revisão', () => {
    it('list com needs_review filtra sugestões da IA de baixa confiança', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

      await service.list('user-1', { page: 1, limit: 10, needs_review: 'true' } as any);

      expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where).toMatchObject({
        categorySource: 'ai', categoryConfidence: { lt: 0.7 },
      });
    });

    it('summary devolve needsReviewCount do próprio usuário', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(5);

      const result = await service.summary('user-1', { page: 1, limit: 10, needs_review: 'true' } as any);

      expect(result.needsReviewCount).toBe(5);
      expect((prisma.transaction.count as jest.Mock).mock.calls[0][0].where).toMatchObject({
        userId: 'user-1', categorySource: 'ai', categoryConfidence: { lt: 0.7 },
      });
      expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where).toMatchObject({ categorySource: 'ai' });
    });

    it('summary conta a fila de revisão só dentro do período e dos filtros da lista', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(2);

      await service.summary('user-1', { page: 1, limit: 10, year: '2026', category_id: 'cat-1' } as any);

      const where = (prisma.transaction.count as jest.Mock).mock.calls[0][0].where;
      expect(where).toMatchObject({ userId: 'user-1', categoryId: 'cat-1', categorySource: 'ai' });
      expect(where.AND).toEqual([months(2026, 1, 2026, 12)]);
    });
  });
});
