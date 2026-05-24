import { InvoiceService } from './invoice.service';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userConsent: {
      findUnique: jest.fn(),
    },
  },
}));

jest.mock('./invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => ({
    parse: jest.fn(),
  })),
}));

jest.mock('../transactions/transactions.ai.service', () => ({
  TransactionAIService: jest.fn().mockImplementation(() => ({
    categorizeTransactionsBatch: jest.fn(),
  })),
}));

jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => ({
    findAll: jest.fn().mockResolvedValue([]),
  })),
}));

import { prisma } from '../../lib/prisma';
import { InvoiceParserService } from './invoice.parser.service';
import { TransactionAIService } from '../transactions/transactions.ai.service';
import { CategoryService } from '../categories/category.service';

const mockPrismaUserConsent = prisma.userConsent.findUnique as jest.Mock;

describe('InvoiceService', () => {
  let service: InvoiceService;
  let mockParser: jest.Mocked<InstanceType<typeof InvoiceParserService>>;
  let mockAiService: jest.Mocked<InstanceType<typeof TransactionAIService>>;
  let mockCategoryService: jest.Mocked<InstanceType<typeof CategoryService>>;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new InvoiceService();
    // Retrieve mock instances created by the constructor
    const parserInstances = (InvoiceParserService as jest.Mock).mock.results;
    mockParser = parserInstances[parserInstances.length - 1]!.value;
    const aiInstances = (TransactionAIService as jest.Mock).mock.results;
    mockAiService = aiInstances[aiInstances.length - 1]!.value;
    const catInstances = (CategoryService as jest.Mock).mock.results;
    mockCategoryService = catInstances[catInstances.length - 1]!.value;
  });

  describe('checkAiConsent', () => {
    it('should return true when no consent record exists (null)', async () => {
      mockPrismaUserConsent.mockResolvedValue(null);

      const result = await service.checkAiConsent('user-1');

      expect(result).toBe(true);
      expect(mockPrismaUserConsent).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        select: { aiProcessing: true },
      });
    });

    it('should return false when aiProcessing is explicitly false', async () => {
      mockPrismaUserConsent.mockResolvedValue({ aiProcessing: false });

      const result = await service.checkAiConsent('user-1');

      expect(result).toBe(false);
    });

    it('should return true when aiProcessing is explicitly true', async () => {
      mockPrismaUserConsent.mockResolvedValue({ aiProcessing: true });

      const result = await service.checkAiConsent('user-1');

      expect(result).toBe(true);
    });
  });

  describe('parseInvoice', () => {
    const userId = 'user-1';
    const fileBuffer = Buffer.from('file-content');
    const mimetype = 'application/pdf';
    const filename = 'invoice.pdf';

    it('should return parseError when parser throws', async () => {
      mockParser.parse.mockRejectedValue(new Error('PDF corrupted'));

      const result = await service.parseInvoice(userId, fileBuffer, mimetype, filename);

      expect(result).toEqual({ parseError: true, message: 'PDF corrupted' });
      expect(mockAiService.categorizeTransactionsBatch).not.toHaveBeenCalled();
    });

    it('should return parseError with fallback message when error has no message', async () => {
      mockParser.parse.mockRejectedValue({});

      const result = await service.parseInvoice(userId, fileBuffer, mimetype, filename);

      expect(result).toEqual({ parseError: true, message: 'Parse error' });
    });

    it('should return noTransactions when parser returns empty array', async () => {
      mockParser.parse.mockResolvedValue([]);

      const result = await service.parseInvoice(userId, fileBuffer, mimetype, filename);

      expect(result).toEqual({ noTransactions: true });
      expect(mockAiService.categorizeTransactionsBatch).not.toHaveBeenCalled();
    });

    it('should convert centavos to reais in returned transactions', async () => {
      mockParser.parse.mockResolvedValue([
        { rawDescription: 'Netflix', rawAmount: 5590, date: '2024-01-15', type: 'expense' },
      ]);
      mockCategoryService.findAll.mockResolvedValue([]);
      mockAiService.categorizeTransactionsBatch.mockResolvedValue([
        {
          description: 'Netflix',
          amount: 5590,
          date: '2024-01-15',
          type: 'expense',
          categoryId: 'cat-1',
          categoryName: 'Entertainment',
          subCategoryId: 'sub-1',
          subCategoryName: 'Streaming',
          confidence: 0.95,
        },
      ]);

      const result = await service.parseInvoice(userId, fileBuffer, mimetype, filename);

      expect(result).not.toHaveProperty('parseError');
      expect(result).not.toHaveProperty('noTransactions');
      const success = result as Exclude<typeof result, { parseError: true } | { noTransactions: true }>;
      expect(success.transactions[0].amount).toBe(55.90);
    });

    it('should map all fields correctly in a successful parse', async () => {
      mockParser.parse.mockResolvedValue([
        { rawDescription: 'Uber', rawAmount: 2500, date: '2024-02-10', type: 'expense' },
      ]);
      mockCategoryService.findAll.mockResolvedValue([]);
      mockAiService.categorizeTransactionsBatch.mockResolvedValue([
        {
          description: 'Uber',
          amount: 2500,
          date: '2024-02-10',
          type: 'expense',
          categoryId: 'cat-2',
          categoryName: 'Transport',
          subCategoryId: undefined,
          subCategoryName: undefined,
          confidence: 0.88,
        },
      ]);

      const result = await service.parseInvoice(userId, fileBuffer, mimetype, filename);

      const success = result as Exclude<typeof result, { parseError: true } | { noTransactions: true }>;
      expect(success.fileName).toBe(filename);
      expect(success.totalFound).toBe(1);
      const tx = success.transactions[0];
      expect(tx.description).toBe('Uber');
      expect(tx.amount).toBe(25.00);
      expect(tx.date).toBe('2024-02-10');
      expect(tx.type).toBe('expense');
      expect(tx.categoryId).toBe('cat-2');
      expect(tx.subCategoryId).toBeNull();
      expect(tx.category).toBe('Transport');
      expect(tx.subCategory).toBeUndefined();
      expect(tx.confidence).toBe(0.88);
      expect(tx.status).toBe('review');
      expect(tx.account).toBe('Importado');
    });

    it('should scope category fetch and AI categorization to userId', async () => {
      mockParser.parse.mockResolvedValue([
        { rawDescription: 'Mercado', rawAmount: 10000, date: '2024-03-01', type: 'expense' },
      ]);
      mockCategoryService.findAll.mockResolvedValue([]);
      mockAiService.categorizeTransactionsBatch.mockResolvedValue([
        {
          description: 'Mercado',
          amount: 10000,
          date: '2024-03-01',
          type: 'expense',
          categoryName: 'Alimentação',
          confidence: 0.9,
        },
      ]);

      await service.parseInvoice('specific-user', fileBuffer, mimetype, filename);

      expect(mockCategoryService.findAll).toHaveBeenCalledWith('specific-user');
      expect(mockAiService.categorizeTransactionsBatch).toHaveBeenCalledWith(
        expect.any(Array),
        'specific-user',
        null,
        expect.any(Array)
      );
    });

    it('should pass parser result correctly to categorizeTransactionsBatch', async () => {
      const extracted = [
        { rawDescription: 'Amazon', rawAmount: 8000, date: '2024-04-05', type: 'expense' as const },
        { rawDescription: 'Salário', rawAmount: 500000, date: '2024-04-01', type: 'income' as const },
      ];
      mockParser.parse.mockResolvedValue(extracted);
      mockCategoryService.findAll.mockResolvedValue([]);
      mockAiService.categorizeTransactionsBatch.mockResolvedValue([
        { description: 'Amazon', amount: 8000, date: '2024-04-05', type: 'expense', categoryName: 'Compras', confidence: 0.9 },
        { description: 'Salário', amount: 500000, date: '2024-04-01', type: 'income', categoryName: 'Receita', confidence: 0.99 },
      ]);

      await service.parseInvoice(userId, fileBuffer, mimetype, filename);

      expect(mockAiService.categorizeTransactionsBatch).toHaveBeenCalledWith(
        [
          { description: 'Amazon', amount: 8000, date: '2024-04-05', type: 'expense' },
          { description: 'Salário', amount: 500000, date: '2024-04-01', type: 'income' },
        ],
        userId,
        null,
        []
      );
    });

    it('should apply fallback date and type when AI result omits them', async () => {
      mockParser.parse.mockResolvedValue([
        { rawDescription: 'Sem Data', rawAmount: 1000, date: '2024-05-01', type: 'expense' },
      ]);
      mockCategoryService.findAll.mockResolvedValue([]);
      // CategorizedResult with date and type omitted (both are optional)
      mockAiService.categorizeTransactionsBatch.mockResolvedValue([
        {
          description: 'Sem Data',
          amount: 1000,
          categoryName: 'Outros',
          confidence: 0.5,
          // date and type intentionally omitted
        },
      ]);

      const result = await service.parseInvoice(userId, fileBuffer, mimetype, filename);

      const success = result as Exclude<typeof result, { parseError: true } | { noTransactions: true }>;
      const tx = success.transactions[0];
      // date fallback: today's ISO date
      expect(tx.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      // type fallback: 'expense'
      expect(tx.type).toBe('expense');
    });
  });
});
