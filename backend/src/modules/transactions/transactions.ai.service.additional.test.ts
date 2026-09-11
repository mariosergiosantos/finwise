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

describe('TransactionAIService additional branches', () => {
  let service: TransactionAIService;

  const flushMicrotasks = () => new Promise(resolve => setImmediate(resolve));
  const mockCategories: ExistingCategory[] = [
    { id: 'cat-1', name: 'Saude', parent_id: null },
    { id: 'sub-1', name: 'Farmacia', parent_id: 'cat-1' },
    { id: 'cat-2', name: 'Servicos', parent_id: null },
    { id: 'sub-2', name: 'Internet', parent_id: 'cat-2' },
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

  it('should use preloaded company intelligence before asking AI', async () => {
    const transactions = [
      { description: 'NET CLARO 1234567890', amount: -12000, type: 'expense' },
    ] as any[];

    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([
      {
        rawDescription: 'NET CLARO [NUM_CONTA]',
        category: 'Servicos',
        subCategory: 'Internet',
        confidence: 0.88,
      },
    ]);
    (prisma.transactionCache.upsert as jest.Mock).mockRejectedValueOnce(new Error('cache write failed'));

    const results = await service.categorizeTransactionsBatch(transactions, 'user-1', null, mockCategories);
    await flushMicrotasks();

    expect(aiAdapter.generate).toHaveBeenCalledTimes(1);
    expect(results).toEqual([
      expect.objectContaining({
        categoryName: 'Servicos',
        subCategoryName: 'Internet',
        categoryId: 'cat-2',
        subCategoryId: 'sub-2',
        confidence: 0.88,
        type: 'expense',
      }),
    ]);
  });

  it('should keep the batch AI result even if transaction cache persistence fails', async () => {
    const transactions: ExtractedTransaction[] = [
      { description: 'Ifood', amount: -9900 },
    ];

    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transactionCache.upsert as jest.Mock).mockRejectedValueOnce(new Error('cache write failed'));
    (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({
      text: '[{"index":0,"categoryName":"Saude","subCategoryName":"Farmacia","confidence":0.9}]',
      provider: 'gemini',
    });

    const results = await service.categorizeTransactionsBatch(transactions, 'user-1', null, mockCategories);
    await flushMicrotasks();

    expect(results).toEqual([
      expect.objectContaining({
        categoryName: 'Saude',
        subCategoryName: 'Farmacia',
        categoryId: 'cat-1',
        subCategoryId: 'sub-1',
        type: 'expense',
      }),
    ]);
  });

  it('should fall back to individual categorization when the batch AI payload is invalid', async () => {
    const transactions: ExtractedTransaction[] = [
      { description: 'Padaria', amount: -1500 },
    ];

    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([]);
    (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({
      text: '[{"categoryName":"Sem indice"}]',
      provider: 'gemini',
    });
    const categorizeSpy = jest.spyOn(service, 'categorizeTransaction').mockResolvedValueOnce({
      categoryName: 'Saude',
      subCategoryName: 'Farmacia',
      categoryId: 'cat-1',
      subCategoryId: 'sub-1',
      confidence: 0.6,
    });

    const results = await service.categorizeTransactionsBatch(transactions, 'user-1', null, mockCategories);

    expect(categorizeSpy).toHaveBeenCalledWith('Padaria', -1500, mockCategories, expect.any(String));
    expect(results[0]).toEqual(expect.objectContaining({
      categoryName: 'Saude',
      subCategoryName: 'Farmacia',
      type: 'expense',
    }));
  });

  it('should fall back to individual categorization when the batch AI call throws', async () => {
    const transactions: ExtractedTransaction[] = [
      { description: 'Academia', amount: -9900 },
    ];

    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([]);
    (aiAdapter.generate as jest.Mock).mockRejectedValueOnce(new Error('batch AI offline'));
    const categorizeSpy = jest.spyOn(service, 'categorizeTransaction').mockResolvedValueOnce({
      categoryName: 'Saude',
      subCategoryName: 'Farmacia',
      confidence: 0.55,
    });

    const results = await service.categorizeTransactionsBatch(transactions, 'user-1', null, mockCategories);

    expect(categorizeSpy).toHaveBeenCalledTimes(1);
    expect(results[0]).toEqual(expect.objectContaining({
      categoryName: 'Saude',
      subCategoryName: 'Farmacia',
      type: 'expense',
    }));
  });

  it('should handle an empty batch without errors', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.companyIntelligence.findMany as jest.Mock).mockResolvedValue([]);

    const results = await service.categorizeTransactionsBatch([], 'user-1', null, mockCategories);

    expect(results).toEqual([]);
    expect(aiAdapter.generate).not.toHaveBeenCalled();
  });
});
