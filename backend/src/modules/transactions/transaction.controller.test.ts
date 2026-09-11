import { TransactionController } from './transaction.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

jest.mock('./transaction.service', () => ({
  transactionService: {
    list: jest.fn(),
    getAnalytics: jest.fn(),
    stats: jest.fn(),
    summary: jest.fn(),
    create: jest.fn(),
    bulk: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    processUpload: jest.fn(),
  },
}));

import { transactionService } from './transaction.service';

const MOCK_UUID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_CAT_UUID = 'a1000000-0000-4000-8000-000000000001';
const MOCK_SUB_CAT_UUID = 'b1000000-0000-4000-8000-000000000002';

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
      const mockResult = {
        data: [{ id: MOCK_UUID, description: 'Transaction 1', amount: 100, date: new Date('2024-01-15') }],
        meta: { page: 1, limit: 10, total: 1 },
      };
      (transactionService.list as jest.Mock).mockResolvedValue(mockResult);
      mockRequest.query = { page: '1', limit: '10', month: '1', year: '2024' };

      await TransactionController.list(mockRequest, mockReply);

      expect(transactionService.list).toHaveBeenCalledWith('user-1', expect.objectContaining({ page: 1, limit: 10 }));
      expect(mockReply.send).toHaveBeenCalledWith(mockResult);
    });
  });

  describe('stats', () => {
    it('should return monthly statistics', async () => {
      const mockStats = {
        income_cents: 100000,
        expenses_cents: 80000,
        balance_cents: 20000,
        burn_rate: { daily_avg_cents: 2581, projected_month_cents: 80000 },
      };
      (transactionService.stats as jest.Mock).mockResolvedValue(mockStats);

      await TransactionController.stats(mockRequest, mockReply);

      expect(transactionService.stats).toHaveBeenCalledWith('user-1');
      expect(mockReply.send).toHaveBeenCalledWith(mockStats);
    });
  });

  describe('getAnalytics', () => {
    it('should return analytics payload', async () => {
      const mockResult = { data: [{ id: MOCK_UUID, description: 'Salary', amount: 2500 }] };
      (transactionService.getAnalytics as jest.Mock).mockResolvedValue(mockResult);

      await TransactionController.getAnalytics(mockRequest, mockReply);

      expect(transactionService.getAnalytics).toHaveBeenCalledWith('user-1');
      expect(mockReply.send).toHaveBeenCalledWith(mockResult);
    });
  });

  describe('summary', () => {
    it('should return summary totals and category breakdown', async () => {
      const mockResult = { totalExpenses: 150, totalIncome: 200, balance: 50, categoryBreakdown: [] };
      (transactionService.summary as jest.Mock).mockResolvedValue(mockResult);
      mockRequest.query = { year: '2024', account: 'Inter', status: 'confirmed' };

      await TransactionController.summary(mockRequest, mockReply);

      expect(transactionService.summary).toHaveBeenCalledWith('user-1', expect.any(Object));
      expect(mockReply.send).toHaveBeenCalledWith(mockResult);
    });
  });

  describe('create', () => {
    it('should create a transaction and return 201', async () => {
      const mockCreated = { id: MOCK_UUID, description: 'Supermercado', amount: 150, date: new Date('2024-01-15') };
      (transactionService.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = {
        description: 'Supermercado',
        amount: 150,
        type: 'expense',
        categoryId: MOCK_CAT_UUID,
        transactionDate: '2024-01-15',
        status: 'confirmed',
      };

      await TransactionController.create(mockRequest, mockReply);

      expect(transactionService.create).toHaveBeenCalledWith('user-1', mockRequest.body);
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ description: 'Supermercado' }));
    });

    it('should return 402 when limit is reached', async () => {
      (transactionService.create as jest.Mock).mockResolvedValue({
        limitReached: true,
        current: 50,
        limit: 50,
        featureKey: 'transactions_per_month',
      });
      mockRequest.body = {
        description: 'Test',
        amount: 10,
        type: 'expense',
        categoryId: MOCK_CAT_UUID,
        transactionDate: '2024-01-01',
        status: 'confirmed',
      };

      await TransactionController.create(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(402);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ featureKey: 'transactions_per_month', limit: 50, current: 50 })
      );
    });
  });

  describe('bulk', () => {
    it('should create multiple transactions and return count', async () => {
      (transactionService.bulk as jest.Mock).mockResolvedValue({ count: 2 });
      mockRequest.body = {
        transactions: [
          {
            description: 'A', amount: 100, type: 'expense',
            categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
            transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed',
          },
          {
            description: 'B', amount: 200, type: 'income',
            categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
            transactionDate: '2024-01-02', billingDate: '2024-01-02', status: 'confirmed',
          },
        ],
      };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(transactionService.bulk).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith({ count: 2 });
    });

    it('should return 402 when limit is reached (zero remaining)', async () => {
      (transactionService.bulk as jest.Mock).mockResolvedValue({
        limitReached: true,
        current: 50,
        limit: 50,
        featureKey: 'transactions_per_month',
      });
      mockRequest.body = {
        transactions: [{
          description: 'A', amount: 100, type: 'expense',
          categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
          transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed',
        }],
      };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(402);
    });

    it('should return 402 with remaining when batch exceeds remaining', async () => {
      (transactionService.bulk as jest.Mock).mockResolvedValue({
        limitReached: true,
        current: 48,
        limit: 50,
        featureKey: 'transactions_per_month',
        remaining: 2,
      });
      mockRequest.body = {
        transactions: Array(5).fill({
          description: 'X', amount: 10, type: 'expense',
          categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
          transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed',
        }),
      };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(402);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ remaining: 2 }));
    });

    it('should return 400 when validation error (missing category pair)', async () => {
      (transactionService.bulk as jest.Mock).mockResolvedValue({
        validationError: true,
        message: 'Categoria e subcategoria são obrigatórias para importar transações.',
        index: 0,
      });
      mockRequest.body = {
        transactions: [{
          description: 'A', amount: 100, type: 'expense',
          categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
          transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed',
        }],
      };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('obrigatórias'), index: 0 })
      );
    });

    it('should return 400 when Zod validation fails (missing required fields)', async () => {
      mockRequest.body = {
        transactions: [{
          description: 'Mercado',
          amount: 123.45,
          type: 'expense',
          category: 'Alimentacao',
          subCategory: 'Supermercado',
          transactionDate: '2024-01-01',
          billingDate: '2024-01-01',
          status: 'confirmed',
        }],
        importedFileId: 'file-1',
      };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(transactionService.bulk).not.toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(400);
    });

    it('should return 500 when bulk creation fails unexpectedly', async () => {
      (transactionService.bulk as jest.Mock).mockRejectedValue(new Error('DB error'));
      mockRequest.body = {
        transactions: [{
          description: 'A', amount: 100, type: 'expense',
          categoryId: MOCK_CAT_UUID, subCategoryId: MOCK_SUB_CAT_UUID,
          transactionDate: '2024-01-01', billingDate: '2024-01-01', status: 'confirmed',
        }],
      };

      await TransactionController.bulk(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Erro ao salvar transações em lote' });
    });
  });

  describe('update', () => {
    it('should update a transaction', async () => {
      const mockUpdated = { id: MOCK_UUID, description: 'New', amount: 200, date: new Date() };
      (transactionService.update as jest.Mock).mockResolvedValue(mockUpdated);
      mockRequest.params = { id: MOCK_UUID };
      mockRequest.body = { description: 'New', amount: 200, categoryId: MOCK_CAT_UUID };

      await TransactionController.update(mockRequest, mockReply);

      expect(transactionService.update).toHaveBeenCalledWith(MOCK_UUID, 'user-1', mockRequest.body);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ description: 'New' }));
    });

    it('should return 404 when transaction not found', async () => {
      (transactionService.update as jest.Mock).mockResolvedValue({ notFound: true });
      mockRequest.params = { id: MOCK_UUID };
      mockRequest.body = { description: 'New' };

      await TransactionController.update(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Transaction not found' });
    });
  });

  describe('delete', () => {
    it('should delete a transaction and return 204', async () => {
      (transactionService.delete as jest.Mock).mockResolvedValue({ ok: true });
      mockRequest.params = { id: MOCK_UUID };

      await TransactionController.delete(mockRequest, mockReply);

      expect(transactionService.delete).toHaveBeenCalledWith(MOCK_UUID, 'user-1');
      expect(mockReply.status).toHaveBeenCalledWith(204);
    });

    it('should return 404 when transaction not found', async () => {
      (transactionService.delete as jest.Mock).mockResolvedValue({ notFound: true });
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

    it('should process file and return uploaded results', async () => {
      const mockFile = {
        filename: 'invoice.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('content')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);
      const mockResult = {
        uploaded: [{ transactionId: MOCK_UUID, description: 'Restaurant', confidence: 0.95 }],
      };
      (transactionService.processUpload as jest.Mock).mockResolvedValue(mockResult);

      await TransactionController.upload(mockRequest, mockReply);

      expect(transactionService.processUpload).toHaveBeenCalledWith(
        'user-1',
        expect.any(Buffer),
        'application/pdf',
        'invoice.pdf',
        mockRequest.log
      );
      expect(mockReply.send).toHaveBeenCalledWith(mockResult);
    });
  });
});
