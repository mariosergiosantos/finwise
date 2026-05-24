import { InvoiceController } from './invoice.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userConsent: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
  },
}));

const mockInvoiceParserService = {
  parse: jest.fn(),
};

const mockTransactionAIService = {
  categorizeTransactionsBatch: jest.fn().mockResolvedValue([]),
};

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

jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => ({
    findAll: jest.fn().mockResolvedValue([]),
  })),
}));

describe('InvoiceController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
    // Default: no consent record → AI processing allowed
    (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);
  });

  describe('parse', () => {
    it('should return 403 when aiProcessing consent is explicitly false', async () => {
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue({ aiProcessing: false });

      mockRequest.file = jest.fn();

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(403);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'AI_PROCESSING_DISABLED' })
      );
      expect(mockRequest.file).not.toHaveBeenCalled();
    });

    it('should allow parse when aiProcessing consent is true', async () => {
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue({ aiProcessing: true });
      mockRequest.file = jest.fn().mockResolvedValue(null);

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
    });

    it('should allow parse when no consent record exists (undefined = not explicitly refused)', async () => {
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);
      mockRequest.file = jest.fn().mockResolvedValue(null);

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
    });

    it('should return 400 when no file is provided', async () => {
      mockRequest.file = jest.fn().mockResolvedValue(null);

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Nenhum arquivo encontrado no campo "file".' });
    });

    it('should return 400 when request.file throws an error', async () => {
      mockRequest.file = jest.fn().mockRejectedValue(new Error('Multipart error'));

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Nenhum arquivo enviado.' });
    });

    it('should return 400 when file buffer is empty', async () => {
      const mockFile = {
        filename: 'empty.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.alloc(0)),
      };

      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Arquivo vazio.' });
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
      }));
      expect(mockReply.send.mock.calls[0][0].detail).toBeUndefined();
    });

    it('should use cached aiService singleton on second successful parse', async () => {
      // This test exercises the false branch of if (!aiService) in getAIService()
      // It runs AFTER the success test above which sets the aiService singleton
      const mockFile = {
        filename: 'invoice2.csv',
        mimetype: 'text/csv',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('csv-content')),
      };

      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      const mockCategorized = [
        {
          description: 'Compra CSV',
          amount: 1000,
          date: '2024-02-01',
          type: 'expense',
          categoryName: 'Compras',
          subCategoryName: 'Online',
          confidence: 0.88,
        },
      ];

      mockInvoiceParserService.parse.mockResolvedValue([
        { rawDescription: 'Compra CSV', rawAmount: 1000, date: '2024-02-01', type: 'expense' },
      ]);
      mockTransactionAIService.categorizeTransactionsBatch.mockResolvedValue(mockCategorized);

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ totalFound: 1 })
      );
    });
  });
});
