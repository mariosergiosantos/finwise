import { TransactionAIService, ExistingCategory } from './transactions.ai.service';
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

describe('TransactionAIService cache branches', () => {
  let service: TransactionAIService;

  const flushMicrotasks = () => new Promise(resolve => setImmediate(resolve));
  const cacheCategories: ExistingCategory[] = [
    { id: '1', name: 'Food', parent_id: null },
    { id: '2', name: 'Restaurants', parent_id: '1' },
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

  it('should return an exact transaction cache match with resolved ids', async () => {
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'cache-1',
      category: 'Food',
      subCategory: 'Restaurants',
      confidence: 0.93,
    });
    (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce(null);

    const result = await service.categorizeTransaction('McDonalds Centro', -3000, cacheCategories);

    expect(aiAdapter.generate).not.toHaveBeenCalled();
    expect(result).toEqual({
      categoryName: 'Food',
      categoryId: '1',
      subCategoryName: 'Restaurants',
      subCategoryId: '2',
      confidence: 0.93,
      source: 'exact_match',
    });
  });

  it('should return a similar transaction cache match with discounted confidence', async () => {
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce(null);
    (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'cache-2',
      category: 'Food',
      subCategory: 'Restaurants',
      confidence: 0.95,
    });

    const result = await service.categorizeTransaction('McDonalds Paulista', -3000, cacheCategories);

    expect(aiAdapter.generate).not.toHaveBeenCalled();
    expect(result).toEqual({
      categoryName: 'Food',
      categoryId: '1',
      subCategoryName: 'Restaurants',
      subCategoryId: '2',
      confidence: 0.855,
      source: 'similar_match',
    });
  });

  it('should default missing exact-match subcategories to Geral', async () => {
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'cache-3',
      category: 'Food',
      subCategory: undefined,
      confidence: 0.7,
    });
    (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce(null);

    const result = await service.categorizeTransaction('Padaria Central', -1200, cacheCategories);

    expect(result).toEqual({
      categoryName: 'Food',
      categoryId: '1',
      subCategoryName: 'Geral',
      confidence: 0.7,
      source: 'exact_match',
    });
  });

  it('should default missing similar-match subcategories to Geral', async () => {
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce(null);
    (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'cache-4',
      category: 'Food',
      subCategory: undefined,
      confidence: 0.8,
    });

    const result = await service.categorizeTransaction('Mercado Central', -1800, cacheCategories);

    expect(result).toEqual(expect.objectContaining({
      categoryName: 'Food',
      categoryId: '1',
      subCategoryName: 'Geral',
      source: 'similar_match',
    }));
    expect(result.confidence).toBeCloseTo(0.72, 5);
  });

  it('should keep the categorization result when saving to TransactionCache fails', async () => {
    const mockJson = `{
      "categoryId": "1",
      "categoryName": "Food",
      "subCategoryId": "2",
      "subCategoryName": "Restaurants",
      "confidence": 0.91
    }`;
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce(null);
    (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce(null);
    (prisma.transactionCache.upsert as jest.Mock).mockRejectedValueOnce(new Error('cache write failed'));
    (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: mockJson, provider: 'gemini' });

    const result = await service.categorizeTransaction('Padaria do Bairro', -1500, cacheCategories);
    await flushMicrotasks();

    expect(result.categoryName).toBe('Food');
    expect(result.source).toBe('ai_generated');
  });

  it('should return cached company intelligence even if transaction cache persistence fails', async () => {
    const lowConfidenceJson = `{ "categoryName": "Outros", "subCategoryName": "Geral", "confidence": 0.3 }`;
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValueOnce(null);
    (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValueOnce(null);
    (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: lowConfidenceJson, provider: 'gemini' });
    (prisma.companyIntelligence.findUnique as jest.Mock).mockResolvedValueOnce({
      category: 'Food',
      subCategory: 'Restaurants',
      confidence: 0.95,
    });
    (prisma.transactionCache.upsert as jest.Mock).mockRejectedValueOnce(new Error('cache write failed'));

    const result = await service.categorizeTransaction('Habibs', -2200, cacheCategories);
    await flushMicrotasks();

    expect(result).toEqual({
      categoryName: 'Food',
      categoryId: '1',
      subCategoryName: 'Restaurants',
      subCategoryId: '2',
      confidence: 0.95,
      source: 'ai_generated',
    });
  });
});
