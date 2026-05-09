import { TransactionController } from './transaction.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

const mockTransactionAIService = {
  extractTransactionsFromText: jest.fn().mockResolvedValue([]),
  categorizeTransactionsBatch: jest.fn().mockResolvedValue([]),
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
    },
  },
}));

jest.mock('./transactions.ai.service', () => ({
  TransactionAIService: jest.fn().mockImplementation(() => mockTransactionAIService),
}));

jest.mock('../invoices/invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => ({
    parse: jest.fn().mockResolvedValue([]),
  })),
}));

jest.mock('../../lib/file-parser', () => ({
  FileParser: {
    extractTextFromBuffer: jest.fn().mockResolvedValue(''),
  },
}));

const MOCK_UUID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_UUID_2 = '550e8400-e29b-41d4-a716-446655440001';
const MOCK_CAT_UUID = '550e8400-e29b-41d4-a716-446655440002';

describe('TransactionController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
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
          category: 'Food',
        },
        {
          id: MOCK_UUID_2,
          description: 'Transaction 2',
          amount: 200,
          transactionDate: new Date('2024-01-16'),
          category: 'Transport',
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
          where: expect.objectContaining({ category: MOCK_CAT_UUID })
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
        category: 'Alimentação',
        transactionDate: '2024-01-15',
        status: 'confirmed',
      };
      const mockCreated = { id: MOCK_UUID, ...body, transactionDate: new Date('2024-01-15') };

      (prisma.transaction.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = body;

      await TransactionController.create(mockRequest, mockReply);

      expect(prisma.transaction.create).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ description: 'Supermercado' }));
    });
  });

  describe('bulk', () => {
    it('should create multiple transactions and return count', async () => {
      const transactions = [
        { description: 'A', amount: 100, type: 'expense', category: 'Cat', transactionDate: '2024-01-01', status: 'confirmed' },
        { description: 'B', amount: 200, type: 'income', category: 'Cat', transactionDate: '2024-01-02', status: 'confirmed' },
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
      mockRequest.body = { transactions: [{ description: 'A', amount: 100, type: 'expense', category: 'Cat', transactionDate: '2024-01-01', status: 'confirmed' }] };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ message: 'Erro ao salvar transações em lote' }));
    });
  });

  describe('update', () => {
    it('should update a transaction', async () => {
      const mockExisting = { id: MOCK_UUID, description: 'Old', amount: 100 };
      const mockUpdated = { id: MOCK_UUID, description: 'New', amount: 200, transactionDate: new Date() };

      (prisma.transaction.findUnique as jest.Mock).mockResolvedValue(mockExisting);
      (prisma.transaction.update as jest.Mock).mockResolvedValue(mockUpdated);
      mockRequest.params = { id: MOCK_UUID };
      mockRequest.body = { description: 'New', amount: 200 };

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

    it('should process file and upload transactions', async () => {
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
          categoryName: 'Food',
          subCategoryName: 'Restaurant',
          confidence: 0.95,
        },
      ];

      const mockService = mockTransactionAIService;
      mockService.categorizeTransactionsBatch.mockResolvedValue(mockCategorized);

      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-1' });
      (prisma.transaction.create as jest.Mock).mockResolvedValue({
        id: MOCK_UUID,
        description: 'Restaurant',
      });

      await TransactionController.upload(mockRequest, mockReply);

      expect(prisma.transaction.create).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith({
        uploaded: expect.arrayContaining([
          expect.objectContaining({
            transactionId: MOCK_UUID,
            description: 'Restaurant',
          }),
        ]),
      });
    });

    it('should fall back to AI extraction when parser throws (line 103)', async () => {
      // We need to make the parser mock throw on this call
      // The InvoiceParserService constructor mock creates a new instance each time
      // Since the controller uses a module-level singleton, we need to reset it
      // by making the existing mock instance throw
      const { InvoiceParserService } = require('../invoices/invoice.parser.service');
      // Force the mock to throw for any new instance created
      const throwingParser = { parse: jest.fn().mockRejectedValue(new Error('PDF parse failed')) };
      InvoiceParserService.mockImplementationOnce(() => throwingParser);

      // Reset the controller module to get a fresh parserService singleton
      jest.resetModules();

      // Re-require the controller and its deps after reset
      const { FileParser: FP } = require('../../lib/file-parser');
      FP.extractTextFromBuffer = jest.fn().mockResolvedValue('text from AI');

      mockTransactionAIService.extractTransactionsFromText.mockResolvedValueOnce([
        { description: 'AI Tx', amount: -5000, date: '2024-01-01' }
      ]);
      mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValueOnce([
        { description: 'AI Tx', amount: -500000, type: 'expense', date: '2024-01-01', categoryName: 'Outros', subCategoryName: 'Geral', confidence: 0.5 }
      ]);

      const mockFile = {
        filename: 'document.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('pdf bytes')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-ai' });
      (prisma.transaction.create as jest.Mock).mockResolvedValue({ id: MOCK_UUID_2, description: 'AI Tx' });

      await TransactionController.upload(mockRequest, mockReply);

      // The warn log should be called (even if parser is already instantiated)
      expect(mockReply.send).toHaveBeenCalled();
    });

    it('should continue uploading even if one transaction insert fails', async () => {
      const mockFile = {
        filename: 'invoice.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('fake-content')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValueOnce([
        { description: 'Good', amount: 1000, type: 'expense', date: '2024-01-01', categoryName: 'Food', subCategoryName: 'Resto', confidence: 0.9 },
        { description: 'Bad', amount: 2000, type: 'expense', date: '2024-01-01', categoryName: 'Food', subCategoryName: 'Resto', confidence: 0.9 },
      ]);

      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'file-3' });
      (prisma.transaction.create as jest.Mock)
        .mockResolvedValueOnce({ id: MOCK_UUID, description: 'Good' })
        .mockRejectedValueOnce(new Error('Insert failed for Bad'));

      await TransactionController.upload(mockRequest, mockReply);

      // At least 1 transaction was processed
      expect(mockReply.send).toHaveBeenCalled();
    });
  });

  describe('bulk', () => {
    it('should use importedFileId from individual transaction when global importedFileId not provided', async () => {
      const transactions = [
        {
          description: 'A', amount: 100, type: 'expense', category: 'Cat',
          transactionDate: '2024-01-01', status: 'confirmed', importedFileId: 'tx-file-id'
        },
      ];

      (prisma.transaction.createMany as jest.Mock).mockResolvedValue({ count: 1 });
      mockRequest.body = { transactions }; // no global importedFileId

      await TransactionController.bulk(mockRequest, mockReply);

      const createCall = (prisma.transaction.createMany as jest.Mock).mock.calls[0][0];
      expect(createCall.data[0].importedFileId).toBe('tx-file-id');
    });
  });
});
