import { TransactionController } from './transaction.controller';
import { createMockSupabase } from '../../test/mocks/supabase.mock';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

const mockTransactionAIService = {
  extractTransactionsFromText: jest.fn().mockResolvedValue([]),
  categorizeTransactionsBatch: jest.fn().mockResolvedValue([]),
};

jest.mock('../../lib/supabase', () => ({
  supabase: jest.requireActual('../../lib/supabase').supabase,
  getUserSupabase: jest.fn(),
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

import { getUserSupabase } from '../../lib/supabase';

const MOCK_UUID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_UUID_2 = '550e8400-e29b-41d4-a716-446655440001';
const MOCK_CAT_UUID = '550e8400-e29b-41d4-a716-446655440002';

describe('TransactionController', () => {
  let mockSupabase: any;
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSupabase = createMockSupabase();
    (getUserSupabase as jest.Mock).mockReturnValue(mockSupabase);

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
          transaction_date: '2024-01-15',
          category_name: 'Food',
        },
        {
          id: MOCK_UUID_2,
          description: 'Transaction 2',
          amount: 200,
          transaction_date: '2024-01-16',
          category_name: 'Transport',
        },
      ];

      mockSupabase.response = { data: mockData, count: 2, error: null };
      mockRequest.query = { page: '1', limit: '10' };

      await TransactionController.list(mockRequest, mockReply);

      expect(mockSupabase.from).toHaveBeenCalledWith('transactions');
      expect(mockReply.send).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ description: 'Transaction 1' }),
        ]),
        meta: { page: 1, limit: 10, total: 2 },
      });
    });

    it('should filter by category_id when provided', async () => {
      mockSupabase.response = { data: [], count: 0, error: null };
      mockRequest.query = { page: '1', limit: '10', category_id: MOCK_CAT_UUID };

      await TransactionController.list(mockRequest, mockReply);

      expect(mockSupabase.eq).toHaveBeenCalledWith('category_id', MOCK_CAT_UUID);
    });

    it('should filter by status when provided', async () => {
      mockSupabase.response = { data: [], count: 0, error: null };
      mockRequest.query = { page: '1', limit: '10', status: 'confirmed' };

      await TransactionController.list(mockRequest, mockReply);

      expect(mockSupabase.eq).toHaveBeenCalledWith('status', 'confirmed');
    });

    it('should throw error when database query fails', async () => {
      mockSupabase.response = { data: null, count: 0, error: new Error('Database error') };
      mockRequest.query = { page: '1', limit: '10' };

      await expect(TransactionController.list(mockRequest, mockReply)).rejects.toThrow('Database error');
    });
  });

  describe('stats', () => {
    it('should return monthly statistics', async () => {
      const mockData = [
        { amount: 1000, type: 'income', status: 'confirmed' },
        { amount: 500, type: 'expense', status: 'confirmed' },
        { amount: 300, type: 'expense', status: 'confirmed' },
      ];

      mockSupabase.response = { data: mockData, error: null };

      await TransactionController.stats(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalled();
      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.income_cents).toBe(100000);
      expect(result.expenses_cents).toBe(80000);
      expect(result.balance_cents).toBe(20000);
      expect(result.burn_rate).toBeDefined();
    });

    it('should handle empty transactions list', async () => {
      mockSupabase.response = { data: [], error: null };

      await TransactionController.stats(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.income_cents).toBe(0);
      expect(result.expenses_cents).toBe(0);
      expect(result.balance_cents).toBe(0);
    });

    it('should throw error when database query fails', async () => {
      mockSupabase.response = { data: null, error: new Error('Database error') };

      await expect(TransactionController.stats(mockRequest, mockReply)).rejects.toThrow('Database error');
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

      const mockCategories = [{ id: MOCK_CAT_UUID, name: 'Food', parent_id: null }];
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

      mockSupabase.response = { data: mockCategories, error: null };

      const mockService = mockTransactionAIService;
      mockService.categorizeTransactionsBatch.mockResolvedValue(mockCategorized);

      mockSupabase.single.mockResolvedValueOnce({
        data: { id: MOCK_UUID },
        error: null,
      });

      await TransactionController.upload(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith({
        uploaded: expect.arrayContaining([
          expect.objectContaining({
            transactionId: MOCK_UUID,
            description: 'Restaurant',
          }),
        ]),
      });
    });
  });
});
