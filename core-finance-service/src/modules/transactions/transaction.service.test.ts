jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    importedFile: {
      create: jest.fn(),
      update: jest.fn(),
    },
  },
}));

jest.mock('../../lib/account-ownership', () => ({
  assertAccountsOwnedBy: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

const mockFindAll = jest.fn();
jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => ({
    findAll: (...args: unknown[]) => mockFindAll(...args),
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
const mockCheckBulk = jest.fn();
jest.mock('../budgets/budget-alert.service', () => ({
  BudgetAlertService: jest.fn().mockImplementation(() => ({
    checkCreate: (...args: unknown[]) => mockCheckCreate(...args),
    checkUpdate: (...args: unknown[]) => mockCheckUpdate(...args),
    checkBulk: (...args: unknown[]) => mockCheckBulk(...args),
  })),
}));

jest.mock('../../lib/file-parser', () => ({
  FileParser: { extractTextFromBuffer: jest.fn() },
}));

jest.mock('../../lib/ai-service.client', () => ({
  aiServiceClient: { extractTransactions: jest.fn(), categorize: jest.fn() },
}));

import { prisma } from '../../lib/prisma';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { FileParser } from '../../lib/file-parser';
import { aiServiceClient } from '../../lib/ai-service.client';
import { TransactionService } from './transaction.service';

const getFeatureLimit = billingFeatureGateClient.getFeatureLimit as jest.Mock;
const extractText = FileParser.extractTextFromBuffer as jest.Mock;
const aiExtract = aiServiceClient.extractTransactions as jest.Mock;
const aiCategorize = aiServiceClient.categorize as jest.Mock;

const CATEGORIES = [
  { id: 'cat-outros', name: 'Outros', parent_id: null },
  { id: 'sub-naoclass', name: 'Outros/Não Classificado', parent_id: 'cat-outros' },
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
    expect(where.billingDate.gte).toEqual(new Date(Date.UTC(2026, 4, 1)));
    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].skip).toBe(10);
    expect(result.data[0]).toMatchObject({ amount: 50.5 });
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 1 });
  });

  it('aplica filtro só por ano quando mês ausente', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20, year: 2026 } as any);

    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where.billingDate.gte).toEqual(new Date(Date.UTC(2026, 0, 1)));
    expect(where.billingDate.lte).toEqual(new Date(Date.UTC(2026, 11, 31, 23, 59, 59, 999)));
  });

  it('não aplica billingDate quando sem ano', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
    await service.list('user-1', { page: 1, limit: 20 } as any);
    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where.billingDate).toBeUndefined();
  });

  it('aplica filtro por account_id e inclui account', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

    await service.list('user-1', { page: 1, limit: 20, account_id: 'acc-1' } as any);

    const call = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0];
    expect(call.where.accountId).toBe('acc-1');
    expect(call.include.account).toEqual({ select: { id: true, name: true, type: true } });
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
});

describe('TransactionService.summary', () => {
  it('soma por tipo e gera categoryBreakdown ordenado, com fallback Outros', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { amount: '100', type: 'expense', category: { name: 'Alimentação' } },
      { amount: '40', type: 'expense', category: null },
      { amount: '500', type: 'income', category: null },
    ]);
    const result = await service.summary('user-1', { year: 2026, month: 5 } as any);
    expect(result.totalExpenses).toBe(140);
    expect(result.totalIncome).toBe(500);
    expect(result.balance).toBe(360);
    expect(result.categoryBreakdown[0]).toEqual({ name: 'Alimentação', total: 100 });
    expect(result.categoryBreakdown[1]).toEqual({ name: 'Outros', total: 40 });
  });

  it('aplica filtro só por ano', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    await service.summary('user-1', { year: 2026 } as any);
    const where = (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;
    expect(where.billingDate.gte).toEqual(new Date(Date.UTC(2026, 0, 1)));
  });
});

describe('TransactionService.create', () => {
  const body = {
    description: 'Compra', amount: 50, type: 'expense',
    transactionDate: '2026-05-10', status: 'confirmed',
  };

  it('retorna limitReached quando atinge limite do plano', async () => {
    getFeatureLimit.mockResolvedValue(2);
    (prisma.transaction.count as jest.Mock).mockResolvedValue(2);
    const result = await service.create('user-1', body as any);
    expect(result).toMatchObject({ limitReached: true, current: 2, limit: 2 });
    expect(prisma.transaction.create).not.toHaveBeenCalled();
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

  it('descarta subCategoryId cujo parent não bate com a categoria', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1', amount: '50', transactionDate: new Date() });
    await service.create('user-1', { ...body, categoryId: 'cat-alim', subCategoryId: 'sub-naoclass' } as any);
    expect(createArgs()).toMatchObject({ categoryId: 'cat-alim', subCategoryId: null });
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
    await service.create('user-1', { ...body, categoryId: 'cat-alim', subCategoryId: 'sub-mercado', billingDate: '2026-05-15' } as any);

    expect(mockCheckCreate).toHaveBeenCalledWith('user-1', {
      categoryId: 'cat-alim',
      billingDate: new Date('2026-05-15'),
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

  it('retorna validationError quando falta par categoria/subcategoria', async () => {
    getFeatureLimit.mockResolvedValue(null);
    const result = await service.bulk('user-1', [{ ...tx, categoryId: undefined, subCategoryId: undefined, category: undefined, subCategory: undefined }] as any);
    expect(result).toMatchObject({ validationError: true, index: 0 });
    expect(prisma.transaction.createMany).not.toHaveBeenCalled();
  });

  it('cria em lote quando válido e usa importedFileId fornecido', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    const result = await service.bulk('user-1', [tx] as any, 'file-1');
    const rows = (prisma.transaction.createMany as jest.Mock).mock.calls[0][0].data;
    expect(rows[0]).toMatchObject({ importedFileId: 'file-1', categoryId: 'cat-alim', accountId: 'acc-1' });
    expect(result).toEqual({ count: 1 });
  });

  it('checa orçamento estourado do lote antes de persistir', async () => {
    getFeatureLimit.mockResolvedValue(null);
    (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    await service.bulk('user-1', [tx] as any);

    expect(mockCheckBulk).toHaveBeenCalledWith('user-1', [
      expect.objectContaining({ categoryId: 'cat-alim', amount: 10, type: 'expense' }),
    ]);
  });
});

describe('TransactionService.update', () => {
  it('retorna notFound quando transação inexistente', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(null);
    expect(await service.update('t1', 'user-1', {} as any)).toEqual({ notFound: true });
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
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1' });
    (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '20', transactionDate: new Date() });
    await service.update('t1', 'user-1', { accountId: 'acc-2' } as any);
    const call = (prisma.transaction.update as jest.Mock).mock.calls[0][0];
    expect(call.data.accountId).toBe('acc-2');
    expect(call.include.account).toEqual({ select: { id: true, name: true, type: true } });
  });

  it('recalcula categoria quando categoryId enviado e converte datas', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: 't1' });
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
      billingDate: new Date('2026-05-01'),
      amount: '30',
      type: 'expense',
    });
    (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '80', transactionDate: new Date() });

    await service.update('t1', 'user-1', { categoryId: 'cat-alim', subCategoryId: 'sub-mercado', amount: 80 } as any);

    expect(mockCheckUpdate).toHaveBeenCalledWith(
      'user-1',
      { categoryId: 'cat-alim', billingDate: new Date('2026-05-01'), amount: 80, type: 'expense' },
      't1',
    );
  });

  it('herda categoria/valor/data existentes quando não enviados na atualização', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      id: 't1',
      categoryId: 'cat-outros',
      billingDate: new Date('2026-05-01'),
      amount: '30',
      type: 'expense',
    });
    (prisma.transaction.update as jest.Mock).mockResolvedValue({ id: 't1', amount: '30', transactionDate: new Date() });

    await service.update('t1', 'user-1', { description: 'Novo' } as any);

    expect(mockCheckUpdate).toHaveBeenCalledWith(
      'user-1',
      { categoryId: 'cat-outros', billingDate: new Date('2026-05-01'), amount: 30, type: 'expense' },
      't1',
    );
  });
});

describe('TransactionService.delete', () => {
  it('retorna notFound quando inexistente', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(null);
    expect(await service.delete('t1', 'user-1')).toEqual({ notFound: true });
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

  beforeEach(() => {
    log.info.mockReset(); log.debug.mockReset(); log.warn.mockReset(); log.error.mockReset();
  });

  it('usa parser determinístico e cria transações categorizadas (status completed)', async () => {
    mockParse.mockResolvedValue([{ rawDescription: 'Mercado', rawAmount: 5000, date: '2026-05-10' }]);
    aiCategorize.mockResolvedValue([
      { description: 'Mercado', amount: 5000, type: 'expense', date: '2026-05-10', categoryName: 'Alimentação', subCategoryName: 'Mercado', confidence: 0.9 },
    ]);
    (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1' });
    (prisma.importedFile.update as jest.Mock).mockResolvedValue({});

    const result = await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(aiExtract).not.toHaveBeenCalled();
    expect(result.uploaded).toHaveLength(1);
    expect(result.uploaded[0]).toMatchObject({ transactionId: 't1', suggestedCategory: 'Alimentação' });
    expect((prisma.importedFile.update as jest.Mock).mock.calls[0][0].data.status).toBe('completed');
  });

  it('cai para IA quando parser falha e usa NOOP log por padrão', async () => {
    mockParse.mockRejectedValue(new Error('parse fail'));
    extractText.mockResolvedValue('texto extraido');
    aiExtract.mockResolvedValue([{ description: 'Loja', amount: 30, type: 'expense', date: '2026-05-10' }]);
    aiCategorize.mockResolvedValue([
      { description: 'Loja', amount: 3000, type: 'expense', date: '2026-05-10', categoryName: 'Alimentação', subCategoryName: 'Mercado', confidence: 0.5 },
    ]);
    (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't2' });
    (prisma.importedFile.update as jest.Mock).mockResolvedValue({});

    const result = await service.processUpload('user-1', buffer, 'application/pdf', 'a.pdf');

    expect(extractText).toHaveBeenCalled();
    expect(aiExtract).toHaveBeenCalledWith('user-1', 'texto extraido');
    expect(result.uploaded).toHaveLength(1);
  });

  it('marca status failed quando todas as inserções falham por categoria ausente', async () => {
    mockParse.mockResolvedValue([{ rawDescription: 'X', rawAmount: 100, date: '2026-05-10' }]);
    aiCategorize.mockResolvedValue([
      { description: 'X', amount: 100, type: 'expense', date: '', categoryName: undefined, subCategoryName: undefined, confidence: 0.1 },
    ]);
    (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
    (prisma.importedFile.update as jest.Mock).mockResolvedValue({});

    const result = await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(result.uploaded).toHaveLength(0);
    expect(prisma.transaction.create).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalled();
    expect((prisma.importedFile.update as jest.Mock).mock.calls[0][0].data.status).toBe('failed');
  });

  it('marca status partial quando parte das inserções falha', async () => {
    mockParse.mockResolvedValue([
      { rawDescription: 'A', rawAmount: 100, date: '2026-05-10' },
      { rawDescription: 'B', rawAmount: 200, date: '2026-05-11' },
    ]);
    aiCategorize.mockResolvedValue([
      { description: 'A', amount: 100, type: 'expense', date: '2026-05-10', categoryName: 'Alimentação', subCategoryName: 'Mercado', confidence: 0.9 },
      { description: 'B', amount: 200, type: 'expense', date: '2026-05-11', categoryName: undefined, subCategoryName: undefined, confidence: 0.2 },
    ]);
    (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1' });
    (prisma.importedFile.update as jest.Mock).mockResolvedValue({});

    const result = await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(result.uploaded).toHaveLength(1);
    expect((prisma.importedFile.update as jest.Mock).mock.calls[0][0].data.status).toBe('partial');
  });

  // Emula a regra do ai-service (categorization.service.ts:556): sem `type`,
  // valor >= 0 vira income. E essa regra que transforma despesa em receita no bug 5.
  function categorizeLikeAiService() {
    aiCategorize.mockImplementation(
      async (
        _userId: string,
        transactions: Array<{ description: string; amount: number; date?: string | null; type?: 'income' | 'expense' }>,
      ) =>
        transactions.map((transaction) => ({
          ...transaction,
          type: transaction.type ?? (transaction.amount >= 0 ? 'income' : 'expense'),
          categoryName: 'Alimentação',
          subCategoryName: 'Mercado',
          confidence: 0.9,
        })),
    );
  }

  function createdTypes(): string[] {
    return (prisma.transaction.create as jest.Mock).mock.calls.map(([args]) => args.data.type);
  }

  it('repassa o type do parser ao ai-service e grava despesa como expense (bug 5)', async () => {
    mockParse.mockResolvedValue([
      { rawDescription: 'Posto Shell', rawAmount: 15000, date: '2026-09-11', type: 'expense' },
      { rawDescription: 'Estorno', rawAmount: 2000, date: '2026-09-12', type: 'income' },
    ]);
    categorizeLikeAiService();
    (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1' });
    (prisma.importedFile.update as jest.Mock).mockResolvedValue({});

    await service.processUpload('user-1', buffer, 'text/csv', 'a.csv', log);

    expect(aiCategorize).toHaveBeenCalledWith(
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
    categorizeLikeAiService();
    (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
    (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: 't1' });
    (prisma.importedFile.update as jest.Mock).mockResolvedValue({});

    await service.processUpload('user-1', buffer, 'application/pdf', 'a.pdf', log);

    expect(aiExtract).toHaveBeenCalledWith('user-1', 'texto extraido');
    expect(aiCategorize).toHaveBeenCalledWith(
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
