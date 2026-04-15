import { InvoiceController } from './invoice.controller';
import { createMockSupabase, MockSupabaseClient } from '../../test/mocks/supabase.mock';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

const mockInvoiceParserService = {
  parse: jest.fn(),
};

const mockTransactionAIService = {
  categorizeTransactionsBatch: jest.fn().mockResolvedValue([]),
};

jest.mock('../../lib/supabase', () => ({
  supabase: jest.requireActual('../../lib/supabase').supabase,
  getUserSupabase: jest.fn(),
}));

jest.mock('./invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => mockInvoiceParserService),
}));

jest.mock('../transactions/transactions.ai.service', () => ({
  TransactionAIService: jest.fn().mockImplementation(() => mockTransactionAIService),
}));

jest.mock('../../lib/file-parser', () => ({
  FileParser: {
    extractTextFromBuffer: jest.fn(),
  },
}));

import { getUserSupabase } from '../../lib/supabase';

describe('InvoiceController', () => {
  let mockSupabase: MockSupabaseClient;
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSupabase = createMockSupabase();
    (getUserSupabase as jest.Mock).mockReturnValue(mockSupabase);

    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('parse', () => {
    it('should return 400 when no file is provided', async () => {
      mockRequest.file = jest.fn().mockResolvedValue(null);

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Nenhum arquivo encontrado no campo "file".' });
    });

    it('should parse invoice file and return extracted transactions', async () => {
      const mockFile = {
        filename: 'invoice.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('fake-pdf-content')),
      };

      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      const mockCategorized = [
        {
          description: 'Netflix Subscription',
          amount: 5590,
          date: '2024-01-15',
          type: 'expense',
          categoryName: 'Entertainment',
          subCategoryName: 'Streaming',
          confidence: 0.95,
        },
      ];

      mockInvoiceParserService.parse.mockResolvedValue([
        {
          rawDescription: 'Netflix Subscription',
          rawAmount: 5590,
          date: '2024-01-15',
          type: 'expense',
        },
      ]);
      mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValue(mockCategorized);
      mockSupabase.response = { data: [], error: null };

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockInvoiceParserService.parse).toHaveBeenCalled();
      expect(mockTransactionAIService.categorizeTransactionsBatch).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith({
        fileName: 'invoice.pdf',
        totalFound: 1,
        transactions: expect.arrayContaining([
          expect.objectContaining({
            description: 'Netflix Subscription',
            category: 'Entertainment',
            subCategory: 'Streaming',
          }),
        ]),
      });
    });

    it('should handle empty parsed result', async () => {
      const mockFile = {
        filename: 'empty.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('empty-content')),
      };

      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      mockInvoiceParserService.parse.mockResolvedValue([]);

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(422);
      expect(mockReply.send).toHaveBeenCalledWith({
        message: 'Nenhuma transação encontrada no arquivo. Verifique se o formato é suportado.',
      });
    });

    it('should throw error when parsing fails', async () => {
      const mockFile = {
        filename: 'corrupted.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('corrupted-content')),
      };

      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      const mockParser = mockInvoiceParserService;
      mockParser.parse.mockRejectedValue(new Error('Failed to parse PDF'));

      await InvoiceController.parse(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(422);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Não foi possível extrair transações do arquivo. Verifique o formato.',
        detail: 'Failed to parse PDF',
      }));
    });
  });
});
