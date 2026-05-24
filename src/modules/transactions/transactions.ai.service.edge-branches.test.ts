import { TransactionAIService, ExtractedTransaction, ExistingCategory } from './transactions.ai.service';
import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import { setLogger } from '../../lib/logger-instance';

jest.mock('../../lib/ai-adapter', () => ({
  aiAdapter: {
    generate: jest.fn(),
  },
}));

jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    companyIntelligence: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn(),
    },
    transactionCache: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
      upsert: jest.fn().mockResolvedValue({}),
    },
  },
}));

describe('TransactionAIService edge branches', () => {
  let service: TransactionAIService;

  const mockCategories: ExistingCategory[] = [
    { id: 'cat-1', name: 'Food', parent_id: null },
    { id: 'sub-1', name: 'General', parent_id: 'cat-1' },
    { id: 'orphan-sub', name: 'Detached', parent_id: 'missing-parent' },
  ];

  beforeAll(() => {
    setLogger({
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      child: jest.fn().mockReturnThis(),
    } as any);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TransactionAIService();
  });

  it('should normalize null dates from extraction payloads to undefined', async () => {
    (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({
      text: '[{"description":"Coffee","amount":-9.9,"date":null}]',
      provider: 'gemini',
    });

    const result = await service.extractTransactionsFromText('extrato');

    expect(result).toEqual([
      { description: 'Coffee', amount: -9.9, date: undefined },
    ]);
  });

  it('should return a historical match without subcategory when one is not stored', async () => {
    (prisma.transaction.findFirst as jest.Mock).mockResolvedValue({
      category: { name: 'Food' },
      subCategory: null,
    });

    const result = await service.findHistoricalMatch('user-1', 'Coffee Shop');

    expect(result).toEqual({
      categoryName: 'Food',
      subCategoryName: undefined,
      confidence: 1,
    });
  });

  it('should keep valid batch items, skip invalid indexes, and default missing subcategory names', async () => {
    const transactions: ExtractedTransaction[] = [
      { description: 'Coffee', amount: -990 },
    ];

    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([]);
    (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({
      text: '[{"index":0,"categoryName":"Food","subCategoryName":null,"confidence":0.9},{"index":99,"categoryName":"Food","subCategoryName":"General","confidence":0.7}]',
      provider: 'gemini',
    });

    const results = await service.categorizeTransactionsBatch(transactions, 'user-1', null, mockCategories);

    expect(results).toEqual([
      expect.objectContaining({
        categoryName: 'Food',
        subCategoryName: 'Outros/Não Classificado',
        categoryId: 'cat-1',
        type: 'expense',
      }),
    ]);
  });

  it('should preserve the provided type when categorizing in batch', async () => {
    const transactions = [
      { description: 'Salary', amount: -1, type: 'income' },
    ] as any[];

    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([]);
    (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({
      text: '[{"index":0,"categoryName":"Food","subCategoryName":"General","confidence":0.9}]',
      provider: 'gemini',
    });

    const results = await service.categorizeTransactionsBatch(transactions, 'user-1', null, mockCategories);

    expect(results[0]).toEqual(expect.objectContaining({ type: 'income' }));
  });

  it('should ignore null company-cnae responses and keep the direct categorization result', async () => {
    const categories: ExistingCategory[] = [
      { id: '1', name: 'Food', parent_id: null },
    ];

    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce(null);
    (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce(null);
    (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValueOnce(null);
    (aiAdapter.generate as jest.Mock)
      .mockResolvedValueOnce({ text: '{"categoryName":"Outros","subCategoryName":"General","confidence":0.3}', provider: 'gemini' })
      .mockResolvedValueOnce({ text: 'null', provider: 'gemini' });

    const result = await service.categorizeTransaction('Empresa desconhecida', -500, categories);

    expect(result).toEqual(expect.objectContaining({
      categoryName: 'Outros',
      confidence: 0.3,
      source: 'ai_generated',
    }));
  });
});
