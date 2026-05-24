import { TransactionService } from './transaction.service';

// ─── Module-level mocks for the services instantiated as class properties ────
// Use `var` so they are hoisted before jest.mock factory functions execute.

var mockAIService = {
  extractTransactionsFromText: jest.fn(),
  categorizeTransactionsBatch: jest.fn(),
};

var mockParserService = {
  parse: jest.fn(),
};

var mockCategoryService = {
  findAll: jest.fn(),
};

jest.mock('./transactions.ai.service', () => ({
  TransactionAIService: jest.fn().mockImplementation(() => mockAIService),
}));

jest.mock('../invoices/invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => mockParserService),
}));

jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => mockCategoryService),
}));

jest.mock('../../lib/file-parser', () => ({
  FileParser: {
    extractTextFromBuffer: jest.fn(),
  },
}));

import { FileParser } from '../../lib/file-parser';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    importedFile: {
      create: jest.fn(),
      update: jest.fn(),
    },
  },
}));

import { prisma } from '../../lib/prisma';

jest.mock('../subscriptions/subscription.service', () => ({
  subscriptionService: {
    getFeatureLimit: jest.fn(),
  },
}));

import { subscriptionService } from '../subscriptions/subscription.service';

// ─── Constants ────────────────────────────────────────────────────────────────

const MOCK_USER_ID = 'user-1';
const MOCK_UUID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_CAT_UUID = 'a1000000-0000-4000-8000-000000000001';
const MOCK_SUB_CAT_UUID = 'b1000000-0000-4000-8000-000000000002';
const MOCK_OUTROS_UUID = 'a1000000-0000-4000-8000-000000000010';
const MOCK_OUTROS_SUB_UUID = 'b1000000-0000-4000-8000-000000000047';

const MOCK_CATEGORIES = [
  { id: MOCK_CAT_UUID, name: 'Alimentação', parent_id: null },
  { id: MOCK_SUB_CAT_UUID, name: 'Supermercado', parent_id: MOCK_CAT_UUID },
  { id: MOCK_OUTROS_UUID, name: 'Outros', parent_id: null },
  { id: MOCK_OUTROS_SUB_UUID, name: 'Outros/Não Classificado', parent_id: MOCK_OUTROS_UUID },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeTransaction(overrides: Record<string, unknown> = {}) {
  return {
    id: MOCK_UUID,
    userId: MOCK_USER_ID,
    description: 'Supermercado',
    amount: 150,
    type: 'expense',
    categoryId: MOCK_CAT_UUID,
    subCategoryId: MOCK_SUB_CAT_UUID,
    transactionDate: new Date('2024-01-15'),
    billingDate: new Date('2024-01-15'),
    status: 'confirmed',
    account: null,
    category: { id: MOCK_CAT_UUID, name: 'Alimentação' },
    subCategory: { id: MOCK_SUB_CAT_UUID, name: 'Supermercado' },
    createdAt: new Date(),
    updatedAt: new Date(),
    importedFileId: null,
    ...overrides,
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('TransactionService', () => {
  let service: TransactionService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TransactionService();
    (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(undefined);
    mockCategoryService.findAll.mockResolvedValue(MOCK_CATEGORIES);
  });

  // ── list ───────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('returns paginated data with date alias and numeric amount', async () => {
      const rawTx = makeTransaction();
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([rawTx]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(1);

      const result = await service.list(MOCK_USER_ID, { page: 1, limit: 10 } as any);

      expect(result.meta).toEqual({ page: 1, limit: 10, total: 1 });
      expect(result.data[0].date).toEqual(rawTx.transactionDate);
      expect(typeof result.data[0].amount).toBe('number');
    });

    it('builds monthly billingDate range when month and year are provided', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

      await service.list(MOCK_USER_ID, { page: 1, limit: 10, month: 1, year: 2024 } as any);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            billingDate: {
              gte: new Date(Date.UTC(2024, 0, 1)),
              lte: new Date(Date.UTC(2024, 1, 0, 23, 59, 59, 999)),
            },
          }),
        })
      );
    });

    it('builds yearly billingDate range when only year is provided', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

      await service.list(MOCK_USER_ID, { page: 1, limit: 10, year: 2024 } as any);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            billingDate: {
              gte: new Date(Date.UTC(2024, 0, 1)),
              lte: new Date(Date.UTC(2024, 11, 31, 23, 59, 59, 999)),
            },
          }),
        })
      );
    });

    it('applies optional filters to the where clause', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);

      await service.list(MOCK_USER_ID, {
        page: 1, limit: 10,
        category_id: MOCK_CAT_UUID,
        sub_category_id: MOCK_SUB_CAT_UUID,
        account: 'Inter',
        status: 'confirmed',
        type: 'expense',
        search: 'mercado',
      } as any);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            categoryId: MOCK_CAT_UUID,
            subCategoryId: MOCK_SUB_CAT_UUID,
            account: 'Inter',
            status: 'confirmed',
            type: 'expense',
            description: { contains: 'mercado', mode: 'insensitive' },
          }),
        })
      );
    });
  });

  // ── getAnalytics ──────────────────────────────────────────────────────────

  describe('getAnalytics', () => {
    it('returns up to 500 transactions with explicit field mapping (no spread)', async () => {
      const rawTx = makeTransaction();
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([rawTx]);

      const result = await service.getAnalytics(MOCK_USER_ID);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: MOCK_USER_ID },
          take: 500,
        })
      );
      expect(result.data[0]).toEqual({
        id: rawTx.id,
        description: rawTx.description,
        amount: Number(rawTx.amount),
        type: rawTx.type,
        category: rawTx.category,
        subCategory: rawTx.subCategory,
        transactionDate: rawTx.transactionDate,
        status: rawTx.status,
        account: rawTx.account,
      });
      // Ensure no extra fields from Prisma Decimal sneak through
      expect('date' in result.data[0]).toBe(false);
    });
  });

  // ── stats ─────────────────────────────────────────────────────────────────

  describe('stats', () => {
    it('computes income, expense, balance and burn_rate', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        { amount: 1000, type: 'income', status: 'confirmed' },
        { amount: 500, type: 'expense', status: 'confirmed' },
        { amount: 300, type: 'expense', status: 'confirmed' },
      ]);

      const result = await service.stats(MOCK_USER_ID);

      expect(result.income_cents).toBe(100000);
      expect(result.expenses_cents).toBe(80000);
      expect(result.balance_cents).toBe(20000);
      expect(result.burn_rate).toBeDefined();
      expect(result.burn_rate.daily_avg_cents).toBeGreaterThanOrEqual(0);
      expect(result.burn_rate.projected_month_cents).toBeGreaterThanOrEqual(0);
    });

    it('returns zeros when no transactions exist', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.stats(MOCK_USER_ID);

      expect(result.income_cents).toBe(0);
      expect(result.expenses_cents).toBe(0);
      expect(result.balance_cents).toBe(0);
    });
  });

  // ── summary ───────────────────────────────────────────────────────────────

  describe('summary', () => {
    it('returns totals, balance and sorted categoryBreakdown', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        { amount: 100, type: 'expense', category: { name: 'Food' } },
        { amount: 50, type: 'expense', category: null },
        { amount: 200, type: 'income', category: null },
      ]);

      const result = await service.summary(MOCK_USER_ID, { page: 1, limit: 10 } as any);

      expect(result.totalExpenses).toBe(150);
      expect(result.totalIncome).toBe(200);
      expect(result.balance).toBe(50);
      expect(result.categoryBreakdown).toEqual([
        { name: 'Food', total: 100 },
        { name: 'Outros', total: 50 },
      ]);
    });

    it('uses "Outros" as fallback category name when category is null', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        { amount: 75, type: 'expense', category: null },
      ]);

      const result = await service.summary(MOCK_USER_ID, { page: 1, limit: 10 } as any);

      expect(result.categoryBreakdown[0].name).toBe('Outros');
    });

    it('builds month+year billingDate range', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      await service.summary(MOCK_USER_ID, { page: 1, limit: 10, month: 5, year: 2026 } as any);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            billingDate: {
              gte: new Date(Date.UTC(2026, 4, 1)),
              lte: new Date(Date.UTC(2026, 5, 0, 23, 59, 59, 999)),
            },
          }),
        })
      );
    });

    it('should build year-only billingDate range when only year is provided', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      const filters = { page: 1, limit: 10, year: 2024 } as any;
      await service.summary(MOCK_USER_ID, filters);
      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            billingDate: {
              gte: new Date(Date.UTC(2024, 0, 1)),
              lte: new Date(Date.UTC(2024, 11, 31, 23, 59, 59, 999)),
            },
          }),
        })
      );
    });
  });

  // ── create ────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('creates transaction and returns mapped object when no limit applies', async () => {
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(undefined);
      const rawTx = makeTransaction();
      (prisma.transaction.create as jest.Mock).mockResolvedValue(rawTx);

      const result = await service.create(MOCK_USER_ID, {
        description: 'Supermercado',
        amount: 150,
        type: 'expense',
        categoryId: MOCK_CAT_UUID,
        transactionDate: '2024-01-15',
        status: 'confirmed',
      } as any);

      expect(prisma.transaction.create).toHaveBeenCalled();
      expect('limitReached' in result).toBe(false);
      expect((result as any).amount).toBe(Number(rawTx.amount));
      expect((result as any).date).toEqual(rawTx.transactionDate);
    });

    it('creates transaction when limit is null (unlimited)', async () => {
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(null);
      const rawTx = makeTransaction();
      (prisma.transaction.create as jest.Mock).mockResolvedValue(rawTx);

      const result = await service.create(MOCK_USER_ID, {
        description: 'Test', amount: 10, type: 'expense',
        categoryId: MOCK_CAT_UUID, transactionDate: '2024-01-01', status: 'confirmed',
      } as any);

      expect(prisma.transaction.count).not.toHaveBeenCalled();
      expect('limitReached' in result).toBe(false);
    });

    it('returns limitReached when current count >= limit', async () => {
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(50);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(50);

      const result = await service.create(MOCK_USER_ID, {
        description: 'Test', amount: 10, type: 'expense',
        categoryId: MOCK_CAT_UUID, transactionDate: '2024-01-01', status: 'confirmed',
      } as any);

      expect('limitReached' in result).toBe(true);
      expect((result as any).current).toBe(50);
      expect((result as any).limit).toBe(50);
      expect((result as any).featureKey).toBe('transactions_per_month');
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });
  });

  // ── bulk ──────────────────────────────────────────────────────────────────

  describe('bulk', () => {
    const validTransaction = {
      description: 'A', amount: 100, type: 'expense',
      categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
      transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed',
    };

    it('creates transactions and returns count when no limit applies', async () => {
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(undefined);
      (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 1 });

      const result = await service.bulk(MOCK_USER_ID, [validTransaction as any]);

      expect(prisma.transaction.createMany).toHaveBeenCalled();
      expect((result as any).count).toBe(1);
    });

    it('returns limitReached when remaining <= 0', async () => {
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(50);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(50);

      const result = await service.bulk(MOCK_USER_ID, [validTransaction as any]);

      expect('limitReached' in result).toBe(true);
      expect((result as any).remaining).toBeUndefined();
      expect(prisma.transaction.createMany).not.toHaveBeenCalled();
    });

    it('returns limitReached with remaining when batch length > remaining', async () => {
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(50);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(48);

      const result = await service.bulk(MOCK_USER_ID, Array(5).fill(validTransaction) as any);

      expect('limitReached' in result).toBe(true);
      expect((result as any).remaining).toBe(2);
    });

    it('returns validationError when category pair cannot be resolved', async () => {
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(undefined);
      // No categories available — none can be resolved
      mockCategoryService.findAll.mockResolvedValueOnce([]);

      const txWithoutCategory = {
        ...validTransaction,
        categoryId: 'nonexistent-uuid',
        subCategoryId: 'nonexistent-sub-uuid',
      };

      const result = await service.bulk(MOCK_USER_ID, [txWithoutCategory as any]);

      expect('validationError' in result).toBe(true);
      expect((result as any).index).toBe(0);
      expect(prisma.transaction.createMany).not.toHaveBeenCalled();
    });

    it('re-throws unexpected database errors', async () => {
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(undefined);
      (prisma.transaction.createMany as jest.Mock).mockRejectedValue(new Error('DB connection lost'));

      await expect(service.bulk(MOCK_USER_ID, [validTransaction as any])).rejects.toThrow('DB connection lost');
    });

    it('should allow bulk when feature limit is null (unlimited)', async () => {
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(null);
      (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 2 });
      (prisma.transaction.count as jest.Mock).mockResolvedValue(999);
      const transactions = [
        { description: 'A', amount: 100, type: 'expense', categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID, transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed' },
        { description: 'B', amount: 200, type: 'income', categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID, transactionDate: '2024-01-02', billingDate: '2024-01-02', status: 'confirmed' },
      ];
      const result = await service.bulk(MOCK_USER_ID, transactions as any, null);
      expect(prisma.transaction.count).not.toHaveBeenCalled();
      expect(result).toEqual({ count: 2 });
    });
  });

  // ── update ────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('updates transaction and returns mapped object', async () => {
      const rawTx = makeTransaction({ description: 'Updated' });
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(rawTx);
      (prisma.transaction.update as jest.Mock).mockResolvedValue(rawTx);

      const result = await service.update(MOCK_UUID, MOCK_USER_ID, { description: 'Updated' } as any);

      expect(prisma.transaction.findFirst).toHaveBeenCalledWith({
        where: { id: MOCK_UUID, userId: MOCK_USER_ID },
      });
      expect(prisma.transaction.update).toHaveBeenCalled();
      expect('notFound' in result).toBe(false);
      expect((result as any).amount).toBe(Number(rawTx.amount));
    });

    it('returns notFound when findFirst returns null', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.update(MOCK_UUID, MOCK_USER_ID, { description: 'X' } as any);

      expect('notFound' in result).toBe(true);
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });
  });

  // ── delete ────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('deletes transaction and returns { ok: true }', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({ id: MOCK_UUID });
      (prisma.transaction.delete as jest.Mock).mockResolvedValue({ id: MOCK_UUID });

      const result = await service.delete(MOCK_UUID, MOCK_USER_ID);

      expect(prisma.transaction.findFirst).toHaveBeenCalledWith({
        where: { id: MOCK_UUID, userId: MOCK_USER_ID },
      });
      expect(prisma.transaction.delete).toHaveBeenCalledWith({ where: { id: MOCK_UUID } });
      expect(result).toEqual({ ok: true });
    });

    it('returns { notFound: true } when findFirst returns null', async () => {
      (prisma.transaction.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.delete(MOCK_UUID, MOCK_USER_ID);

      expect(result).toEqual({ notFound: true });
      expect(prisma.transaction.delete).not.toHaveBeenCalled();
    });
  });

  // ── processUpload ─────────────────────────────────────────────────────────

  describe('processUpload', () => {
    const buffer = Buffer.from('content');
    const mimetype = 'application/pdf';
    const filename = 'invoice.pdf';

    beforeEach(() => {
      mockCategoryService.findAll.mockResolvedValue(MOCK_CATEGORIES);
      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
      (prisma.importedFile.update as jest.Mock).mockResolvedValue({});
    });

    it('extracts via parser when it succeeds and creates transactions', async () => {
      mockParserService.parse.mockResolvedValue([{
        rawDescription: 'Restaurant',
        rawAmount: 5000,
        date: '2024-01-15',
        type: 'expense',
      }]);

      mockAIService.categorizeTransactionsBatch.mockResolvedValue([{
        description: 'Restaurant',
        amount: 5000,
        type: 'expense',
        date: '2024-01-15',
        categoryId: MOCK_CAT_UUID,
        categoryName: 'Alimentação',
        subCategoryId: MOCK_SUB_CAT_UUID,
        subCategoryName: 'Supermercado',
        confidence: 0.95,
      }]);

      (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: MOCK_UUID, description: 'Restaurant' });

      const result = await service.processUpload(MOCK_USER_ID, buffer, mimetype, filename);

      expect(mockParserService.parse).toHaveBeenCalled();
      expect(result.uploaded).toHaveLength(1);
      expect(result.uploaded[0].transactionId).toBe(MOCK_UUID);
    });

    it('falls back to AI extraction when parser throws and calls log.warn', async () => {
      const mockLog = { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
      mockParserService.parse.mockRejectedValue(new Error('parser exploded'));
      (FileParser.extractTextFromBuffer as jest.Mock).mockResolvedValue('some text');
      mockAIService.extractTransactionsFromText.mockResolvedValue([{
        description: 'AI Transaction', amount: 12.34, date: '2024-01-15',
      }]);
      mockAIService.categorizeTransactionsBatch.mockResolvedValue([{
        description: 'AI Transaction',
        amount: 1234,
        type: 'expense',
        date: '2024-01-15',
        categoryId: MOCK_CAT_UUID,
        categoryName: 'Alimentação',
        subCategoryId: MOCK_SUB_CAT_UUID,
        subCategoryName: 'Supermercado',
        confidence: 0.8,
      }]);
      (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: MOCK_UUID, description: 'AI Transaction' });

      const result = await service.processUpload(MOCK_USER_ID, buffer, mimetype, filename, mockLog);

      expect(mockLog.warn).toHaveBeenCalledWith(
        expect.objectContaining({ error: 'parser exploded' }),
        expect.stringContaining('falhou')
      );
      expect(FileParser.extractTextFromBuffer).toHaveBeenCalled();
      expect(mockAIService.extractTransactionsFromText).toHaveBeenCalledWith('some text');
      expect(result.uploaded).toHaveLength(1);
    });

    it('skips transaction and marks status "failed" when category pair cannot be resolved', async () => {
      mockParserService.parse.mockResolvedValue([]);
      (FileParser.extractTextFromBuffer as jest.Mock).mockResolvedValue('text');
      mockAIService.extractTransactionsFromText.mockResolvedValue([{ description: 'Unknown', amount: 10, date: '2024-01-01' }]);
      mockAIService.categorizeTransactionsBatch.mockResolvedValue([{
        description: 'Unknown',
        amount: 1000,
        type: 'expense',
        date: '2024-01-01',
        categoryId: undefined,
        categoryName: 'NoExistente',
        confidence: 0.1,
      }]);
      // No matching categories
      mockCategoryService.findAll.mockResolvedValueOnce([]);

      const result = await service.processUpload(MOCK_USER_ID, buffer, mimetype, filename);

      expect(prisma.transaction.create).not.toHaveBeenCalled();
      expect(prisma.importedFile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'failed', transactionsCount: 0 }),
        })
      );
      expect(result.uploaded).toHaveLength(0);
    });

    it('sets status "partial" when some transactions succeed and some fail', async () => {
      mockParserService.parse.mockResolvedValue([]);
      (FileParser.extractTextFromBuffer as jest.Mock).mockResolvedValue('text');
      mockAIService.extractTransactionsFromText.mockResolvedValue([
        { description: 'Good', amount: 10, date: '2024-01-01' },
        { description: 'Bad', amount: 20, date: '2024-01-01' },
      ]);
      mockAIService.categorizeTransactionsBatch.mockResolvedValue([
        {
          description: 'Good', amount: 1000, type: 'expense', date: '2024-01-01',
          categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
          categoryName: 'Alimentação', subCategoryName: 'Supermercado', confidence: 0.9,
        },
        {
          description: 'Bad', amount: 2000, type: 'expense', date: '2024-01-01',
          categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
          categoryName: 'Alimentação', subCategoryName: 'Supermercado', confidence: 0.9,
        },
      ]);
      (prisma.transaction.create as jest.Mock)
        .mockResolvedValueOnce({ id: MOCK_UUID, description: 'Good' })
        .mockRejectedValueOnce(new Error('Insert failed'));

      await service.processUpload(MOCK_USER_ID, buffer, mimetype, filename);

      expect(prisma.importedFile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'partial', transactionsCount: 1 }),
        })
      );
    });
  });
});
