import { TransactionController } from './transaction.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

var mockTransactionAIService = {
  extractTransactionsFromText: jest.fn().mockResolvedValue([]),
  categorizeTransactionsBatch: jest.fn().mockResolvedValue([]),
};
var mockInvoiceParserService = {
  parse: jest.fn().mockResolvedValue([]),
};
var mockExtractTextFromBuffer = jest.fn().mockResolvedValue('');
var mockCategoryService = {
  findAll: jest.fn().mockResolvedValue([]),
};

jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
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

jest.mock('./transactions.ai.service', () => ({
  TransactionAIService: jest.fn().mockImplementation(() => mockTransactionAIService),
}));

jest.mock('../invoices/invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => mockInvoiceParserService),
}));

jest.mock('../../lib/file-parser', () => ({
  FileParser: {
    extractTextFromBuffer: (...args: any[]) => mockExtractTextFromBuffer(...args),
  },
}));

jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => mockCategoryService),
}));

jest.mock('../subscriptions/subscription.service', () => ({
  subscriptionService: {
    getFeatureLimit: jest.fn(),
  },
}));

import { subscriptionService } from '../subscriptions/subscription.service';

const MOCK_UUID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_UUID_2 = '550e8400-e29b-41d4-a716-446655440001';
const MOCK_CAT_UUID = 'a1000000-0000-4000-8000-000000000001';
const MOCK_OUTROS_UUID = 'a1000000-0000-4000-8000-000000000010';
const MOCK_SUB_CAT_UUID = 'b1000000-0000-4000-8000-000000000002';
const MOCK_OUTROS_SUB_UUID = 'b1000000-0000-4000-8000-000000000047';
const MOCK_CATEGORIES = [
  { id: MOCK_CAT_UUID, name: 'Alimentação', parent_id: null },
  { id: MOCK_SUB_CAT_UUID, name: 'Supermercado', parent_id: MOCK_CAT_UUID },
  { id: MOCK_OUTROS_UUID, name: 'Outros', parent_id: null },
  { id: MOCK_OUTROS_SUB_UUID, name: 'Outros/Não Classificado', parent_id: MOCK_OUTROS_UUID },
];

describe('TransactionController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockTransactionAIService.extractTransactionsFromText.mockResolvedValue([]);
    mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValue([]);
    mockInvoiceParserService.parse.mockResolvedValue([]);
    mockExtractTextFromBuffer.mockResolvedValue('');
    mockCategoryService.findAll.mockResolvedValue(MOCK_CATEGORIES);
    // Por padrão: sem limite de transações (undefined = feature não no plano não bloqueante)
    (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(undefined);
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('list', () => {
    it('should return paginated transactions list', async () => {
      const mockData = [
        {
          id: MOCK_UUID,
          description: 'Transaction 1',
          amount: 100,
          transactionDate: new Date('2024-01-15'),
          category: { id: MOCK_CAT_UUID, name: 'Alimentação' },
          subCategory: null,
        },
        {
          id: MOCK_UUID_2,
          description: 'Transaction 2',
          amount: 200,
          transactionDate: new Date('2024-01-16'),
          category: { id: MOCK_CAT_UUID, name: 'Transporte' },
          subCategory: null,
        },
      ];

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(mockData);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(2);
      mockRequest.query = { page: '1', limit: '10', month: '1', year: '2024' };

      await TransactionController.list(mockRequest, mockReply);

      expect(prisma.transaction.findMany).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ description: 'Transaction 1' }),
        ]),
        meta: { page: 1, limit: 10, total: 2 },
      });
    });

    it('should filter by category_id (UUID) when provided', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      mockRequest.query = { page: '1', limit: '10', month: '1', year: '2024', category_id: MOCK_CAT_UUID };

      await TransactionController.list(mockRequest, mockReply);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ categoryId: MOCK_CAT_UUID })
        })
      );
    });

    it('should filter by status when provided', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      mockRequest.query = { page: '1', limit: '10', month: '1', year: '2024', status: 'confirmed' };

      await TransactionController.list(mockRequest, mockReply);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: 'confirmed' })
        })
      );
    });

    it('should filter by search when provided', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      mockRequest.query = { page: '1', limit: '10', month: '1', year: '2024', search: 'uber' };

      await TransactionController.list(mockRequest, mockReply);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            description: expect.objectContaining({ contains: 'uber', mode: 'insensitive' })
          })
        })
      );
    });

    it('should build a yearly billingDate range when only year is provided', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      mockRequest.query = {
        page: '1',
        limit: '10',
        year: '2024',
        sub_category_id: MOCK_UUID_2,
        account: 'Inter',
        type: 'expense',
      };

      await TransactionController.list(mockRequest, mockReply);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            billingDate: {
              gte: new Date(Date.UTC(2024, 0, 1)),
              lte: new Date(Date.UTC(2024, 11, 31, 23, 59, 59, 999)),
            },
            subCategoryId: MOCK_UUID_2,
            account: 'Inter',
            type: 'expense',
          }),
        })
      );
    });
  });

  describe('stats', () => {
    it('should return monthly statistics', async () => {
      const mockData = [
        { amount: 1000, type: 'income', status: 'confirmed' },
        { amount: 500, type: 'expense', status: 'confirmed' },
        { amount: 300, type: 'expense', status: 'confirmed' },
      ];

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(mockData);

      await TransactionController.stats(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalled();
      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.income_cents).toBe(100000);
      expect(result.expenses_cents).toBe(80000);
      expect(result.balance_cents).toBe(20000);
      expect(result.burn_rate).toBeDefined();
    });

    it('should handle empty transactions list', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      await TransactionController.stats(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.income_cents).toBe(0);
      expect(result.expenses_cents).toBe(0);
      expect(result.balance_cents).toBe(0);
    });
  });

  describe('create', () => {
    it('should create a transaction and return 201', async () => {
      const body = {
        description: 'Supermercado',
        amount: 150,
        type: 'expense',
        categoryId: MOCK_CAT_UUID,
        transactionDate: '2024-01-15',
        billingDate: '2024-01-15',
        status: 'confirmed',
      };
      const mockCreated = {
        id: MOCK_UUID, ...body,
        transactionDate: new Date('2024-01-15'),
        category: { id: MOCK_CAT_UUID, name: 'Alimentação' },
        subCategory: null,
      };

      (prisma.transaction.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = body;

      await TransactionController.create(mockRequest, mockReply);

      expect(prisma.transaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ categoryId: MOCK_CAT_UUID }),
        })
      );
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ description: 'Supermercado' }));
    });
  });

  describe('bulk', () => {
    it('should create multiple transactions and return count', async () => {
      const transactions = [
        { description: 'A', amount: 100, type: 'expense', categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID, transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed' },
        { description: 'B', amount: 200, type: 'income', categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID, transactionDate: '2024-01-02', billingDate: '2024-01-02', status: 'confirmed' },
      ];

      (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 2 });
      mockRequest.body = { transactions };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(prisma.transaction.createMany).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith({ count: 2 });
    });

    it('should return 500 when bulk creation fails', async () => {
      (prisma.transaction.createMany as jest.Mock).mockRejectedValue(new Error('DB error'));
      mockRequest.body = { transactions: [{ description: 'A', amount: 100, type: 'expense', categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID, transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed' }] };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Erro ao salvar transações em lote' });
    });

    it('should use importedFileId from individual transaction when global importedFileId not provided', async () => {
      const transactions = [
        {
          description: 'A', amount: 100, type: 'expense', categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
          transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed', importedFileId: MOCK_UUID_2
        },
      ];

      (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 1 });
      mockRequest.body = { transactions };

      await TransactionController.bulk(mockRequest, mockReply);

      const createCall = (prisma.transaction.createMany as jest.Mock).mock.calls[0][0];
      expect(createCall.data[0].importedFileId).toBe(MOCK_UUID_2);
    });

    it('should reject reviewed import payload without category IDs', async () => {
      const transactions = [
        {
          description: 'Mercado',
          amount: 123.45,
          type: 'expense',
          category: 'Alimentacao',
          subCategory: 'Supermercado',
          transactionDate: '2024-01-01',
          billingDate: '2024-01-01',
          status: 'confirmed',
        },
      ];

      (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 1 });
      mockRequest.body = { transactions, importedFileId: 'file-1' };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(prisma.transaction.createMany).not.toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({
        message: 'Categoria e subcategoria são obrigatórias para importar transações.',
      });
    });

    it('should keep provided subcategory UUID when it belongs to the resolved category', async () => {
      const transactions = [
        {
          description: 'Mercado',
          amount: 100,
          type: 'expense',
          categoryId: MOCK_CAT_UUID,
          subCategoryId: MOCK_SUB_CAT_UUID,
          transactionDate: '2024-01-01',
          billingDate: '2024-01-01',
          status: 'confirmed',
        },
      ];

      (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 1 });
      mockRequest.body = { transactions };

      await TransactionController.bulk(mockRequest, mockReply);

      const createCall = (prisma.transaction.createMany as jest.Mock).mock.calls[0][0];
      expect(createCall.data[0].subCategoryId).toBe(MOCK_SUB_CAT_UUID);
    });

    it('should reject provided subcategory UUID when it does not belong to the category', async () => {
      const transactions = [
        {
          description: 'Mercado',
          amount: 100,
          type: 'expense',
          categoryId: MOCK_OUTROS_UUID,
          subCategoryId: MOCK_SUB_CAT_UUID,
          transactionDate: '2024-01-01',
          billingDate: '2024-01-01',
          status: 'confirmed',
        },
        {
          description: 'Categoria pai enviada como subcategoria',
          amount: 200,
          type: 'expense',
          categoryId: MOCK_CAT_UUID,
          subCategoryId: MOCK_CAT_UUID,
          transactionDate: '2024-01-01',
          billingDate: '2024-01-01',
          status: 'confirmed',
        },
      ];

      (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 2 });
      mockRequest.body = { transactions };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(prisma.transaction.createMany).not.toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({
        message: 'Categoria e subcategoria são obrigatórias para importar transações.',
        index: 0,
      });
    });
  });

  describe('update', () => {
    it('should update a transaction', async () => {
      const mockExisting = { id: MOCK_UUID, description: 'Old', amount: 100 };
      const mockUpdated = {
        id: MOCK_UUID, description: 'New', amount: 200, transactionDate: new Date(),
        category: { id: MOCK_CAT_UUID, name: 'Alimentação' }, subCategory: null,
      };

      (prisma.transaction.findUnique as jest.Mock).mockResolvedValue(mockExisting);
      (prisma.transaction.update as jest.Mock).mockResolvedValue(mockUpdated);
      mockRequest.params = { id: MOCK_UUID };
      mockRequest.body = { description: 'New', amount: 200, categoryId: MOCK_CAT_UUID };

      await TransactionController.update(mockRequest, mockReply);

      expect(prisma.transaction.update).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ description: 'New' }));
    });

    it('should return 404 when transaction not found', async () => {
      (prisma.transaction.findUnique as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_UUID };
      mockRequest.body = { description: 'New' };

      await TransactionController.update(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Transaction not found' });
    });
  });

  describe('delete', () => {
    it('should delete a transaction and return 204', async () => {
      (prisma.transaction.findUnique as jest.Mock).mockResolvedValue({ id: MOCK_UUID });
      (prisma.transaction.delete as jest.Mock).mockResolvedValue({ id: MOCK_UUID });
      mockRequest.params = { id: MOCK_UUID };

      await TransactionController.delete(mockRequest, mockReply);

      expect(prisma.transaction.delete).toHaveBeenCalledWith({ where: { id: MOCK_UUID } });
      expect(mockReply.status).toHaveBeenCalledWith(204);
    });

    it('should return 404 when transaction not found', async () => {
      (prisma.transaction.findUnique as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_UUID };

      await TransactionController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Transaction not found' });
    });
  });

  describe('upload', () => {
    it('should return 400 when no file is provided', async () => {
      mockRequest.file = jest.fn().mockResolvedValue(null);

      await TransactionController.upload(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'No file provided.' });
    });

    it('should process file and upload transactions using category UUIDs', async () => {
      const mockFile = {
        filename: 'invoice.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('fake-pdf-content')),
      };

      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      const mockCategorized = [
        {
          description: 'Restaurant',
          amount: 5000,
          type: 'expense',
          date: '2024-01-15',
          categoryId: MOCK_CAT_UUID,
          categoryName: 'Alimentação',
          subCategoryId: MOCK_SUB_CAT_UUID,
          subCategoryName: 'Supermercado',
          confidence: 0.95,
        },
      ];

      mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValue(mockCategorized);

      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
      (prisma.transaction.create as jest.Mock).mockResolvedValue({
        id: MOCK_UUID,
        description: 'Restaurant',
      });

      await TransactionController.upload(mockRequest, mockReply);

      expect(prisma.transaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ categoryId: MOCK_CAT_UUID }),
        })
      );
      expect(mockReply.send).toHaveBeenCalledWith({
        uploaded: expect.arrayContaining([
          expect.objectContaining({ transactionId: MOCK_UUID, description: 'Restaurant' }),
        ]),
      });
    });

    it('should resolve fallback category by name when AI returns no categoryId', async () => {
      const mockFile = {
        filename: 'invoice.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('content')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValueOnce([
        { description: 'Unknown', amount: 1000, type: 'expense', date: '2024-01-01',
          categoryId: undefined, categoryName: 'Outros', subCategoryName: 'Outros/Não Classificado', confidence: 0.3 },
      ]);

      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-2' });
      (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: MOCK_UUID_2, description: 'Unknown' });

      await TransactionController.upload(mockRequest, mockReply);

      const createCall = (prisma.transaction.create as jest.Mock).mock.calls[0][0];
      expect(createCall.data.categoryId).toBe(MOCK_OUTROS_UUID);
      expect(createCall.data.subCategoryId).toBe(MOCK_OUTROS_SUB_UUID);
    });

    it('should skip upload transactions when no category pair can be resolved', async () => {
      const mockFile = {
        filename: 'invoice.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('content')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);
      mockCategoryService.findAll.mockResolvedValueOnce([]);

      mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValueOnce([
        { description: 'Unknown', amount: 1000, type: 'expense', date: '2024-01-01',
          categoryId: undefined, categoryName: 'Outros', confidence: 0.3 },
      ]);

      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-null-category' });
      (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: MOCK_UUID_2, description: 'Unknown' });

      await TransactionController.upload(mockRequest, mockReply);

      expect(prisma.transaction.create).not.toHaveBeenCalled();
      expect(prisma.importedFile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'failed', transactionsCount: 0 }),
        })
      );
    });

    it('should continue uploading even if one transaction insert fails', async () => {
      const mockFile = {
        filename: 'invoice.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('fake-content')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValueOnce([
        { description: 'Good', amount: 1000, type: 'expense', date: '2024-01-01', categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID, categoryName: 'Alimentação', subCategoryName: 'Supermercado', confidence: 0.9 },
        { description: 'Bad',  amount: 2000, type: 'expense', date: '2024-01-01', categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID, categoryName: 'Alimentação', subCategoryName: 'Supermercado', confidence: 0.9 },
      ]);

      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-3' });
      (prisma.transaction.create as jest.Mock)
        .mockResolvedValueOnce({ id: MOCK_UUID, description: 'Good' })
        .mockRejectedValueOnce(new Error('Insert failed for Bad'));

      await TransactionController.upload(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalled();
    });

    it('should fall back to AI extraction when the deterministic parser throws', async () => {
      const mockFile = {
        filename: 'invoice.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('parser-failure')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      mockInvoiceParserService.parse.mockRejectedValueOnce(new Error('parser exploded'));
      mockExtractTextFromBuffer.mockResolvedValueOnce('parsed by OCR');
      mockTransactionAIService.extractTransactionsFromText.mockResolvedValueOnce([
        { description: 'AI Groceries', amount: 12.34, date: '2024-01-15' },
      ]);
      mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValueOnce([
        {
          description: 'AI Groceries',
          amount: 1234,
          type: 'expense',
          date: '2024-01-15',
          categoryId: MOCK_CAT_UUID,
          categoryName: 'AlimentaÃ§Ã£o',
          subCategoryId: MOCK_SUB_CAT_UUID,
          subCategoryName: 'Supermercado',
          confidence: 0.87,
        },
      ]);

      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-ia' });
      (prisma.transaction.create as jest.Mock).mockResolvedValue({
        id: MOCK_UUID,
        description: 'AI Groceries',
      });

      await TransactionController.upload(mockRequest, mockReply);

      expect(mockRequest.log.warn).toHaveBeenCalledWith(
        { error: 'parser exploded' },
        expect.stringContaining('falhou')
      );
      expect(mockExtractTextFromBuffer).toHaveBeenCalledWith(expect.any(Buffer), 'invoice.pdf');
      expect(mockTransactionAIService.extractTransactionsFromText).toHaveBeenCalledWith('parsed by OCR');
      expect(mockTransactionAIService.categorizeTransactionsBatch).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            description: 'AI Groceries',
            amount: 1234,
            date: '2024-01-15',
          }),
        ],
        'user-1',
        null,
        MOCK_CATEGORIES
      );
      expect(mockReply.send).toHaveBeenCalledWith({
        uploaded: [
          expect.objectContaining({
            transactionId: MOCK_UUID,
            description: 'AI Groceries',
          }),
        ],
      });
    });
  });

  describe('getAnalytics', () => {
    it('should return analytics payload with normalized amounts', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        {
          id: MOCK_UUID,
          description: 'Salary',
          amount: 2500,
          type: 'income',
          category: { id: MOCK_CAT_UUID, name: 'Receita' },
          subCategory: null,
          transactionDate: new Date('2024-01-15'),
          status: 'confirmed',
          account: 'Banco A',
        },
      ]);

      await TransactionController.getAnalytics(mockRequest, mockReply);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1' },
          take: 500,
        })
      );
      expect(mockReply.send).toHaveBeenCalledWith({
        data: [
          {
            id: MOCK_UUID,
            description: 'Salary',
            amount: 2500,
            type: 'income',
            category: { id: MOCK_CAT_UUID, name: 'Receita' },
            subCategory: null,
            transactionDate: new Date('2024-01-15'),
            status: 'confirmed',
            account: 'Banco A',
          },
        ],
      });
    });
  });

  describe('summary', () => {
    it('should summarize totals and category breakdown with year-only filters', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        { amount: 100, type: 'expense', category: { name: 'Food' } },
        { amount: 50, type: 'expense', category: null },
        { amount: 200, type: 'income', category: null },
      ]);
      mockRequest.query = {
        year: '2024',
        account: 'Inter',
        status: 'confirmed',
        search: 'mercado',
      };

      await TransactionController.summary(mockRequest, mockReply);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            billingDate: {
              gte: new Date(Date.UTC(2024, 0, 1)),
              lte: new Date(Date.UTC(2024, 11, 31, 23, 59, 59, 999)),
            },
            account: 'Inter',
            status: 'confirmed',
            description: { contains: 'mercado', mode: 'insensitive' },
          }),
        })
      );
      expect(mockReply.send).toHaveBeenCalledWith({
        totalExpenses: 150,
        totalIncome: 200,
        balance: 50,
        categoryBreakdown: [
          { name: 'Food', total: 100 },
          { name: 'Outros', total: 50 },
        ],
      });
    });
  });
});
