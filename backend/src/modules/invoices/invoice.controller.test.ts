import { InvoiceController } from './invoice.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

jest.mock('./invoice.service', () => ({
  invoiceService: {
    checkAiConsent: jest.fn(),
    parseInvoice: jest.fn(),
  },
}));

import { invoiceService } from './invoice.service';

const mockInvoiceService = invoiceService as jest.Mocked<typeof invoiceService>;

describe('InvoiceController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
    // Default: AI consent allowed
    mockInvoiceService.checkAiConsent.mockResolvedValue(true);
  });

  describe('parse', () => {
    it('should return 403 when aiProcessing consent is explicitly false', async () => {
      mockInvoiceService.checkAiConsent.mockResolvedValue(false);
      mockRequest.file = jest.fn();

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(403);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'AI_PROCESSING_DISABLED' })
      );
      expect(mockRequest.file).not.toHaveBeenCalled();
    });

    it('should allow parse when consent is granted', async () => {
      mockInvoiceService.checkAiConsent.mockResolvedValue(true);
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

    it('should return 422 when parseInvoice returns parseError', async () => {
      const mockFile = {
        filename: 'corrupted.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('corrupted-content')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);
      mockInvoiceService.parseInvoice.mockResolvedValue({ parseError: true, message: 'Parse failed' });

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(422);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Não foi possível extrair transações do arquivo. Verifique o formato.',
      }));
      expect(mockReply.send.mock.calls[0][0].detail).toBeUndefined();
    });

    it('should return 422 when parseInvoice returns noTransactions', async () => {
      const mockFile = {
        filename: 'empty.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('some-content')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);
      mockInvoiceService.parseInvoice.mockResolvedValue({ noTransactions: true });

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(422);
      expect(mockReply.send).toHaveBeenCalledWith({
        message: 'Nenhuma transação encontrada no arquivo. Verifique se o formato é suportado.',
      });
    });

    it('should return 200 with transactions when parseInvoice succeeds', async () => {
      const mockFile = {
        filename: 'invoice.pdf',
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('fake-pdf-content')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);

      const successResult = {
        fileName: 'invoice.pdf',
        totalFound: 1,
        transactions: [
          {
            description: 'Netflix Subscription',
            amount: 55.90,
            date: '2024-01-15',
            type: 'expense',
            categoryId: null,
            subCategoryId: null,
            category: 'Entertainment',
            subCategory: 'Streaming',
            confidence: 0.95,
            status: 'review' as const,
            account: 'Importado' as const,
          },
        ],
      };
      mockInvoiceService.parseInvoice.mockResolvedValue(successResult);

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(200);
      expect(mockReply.send).toHaveBeenCalledWith(successResult);
    });

    it('should pass userId, buffer, mimetype and filename to parseInvoice', async () => {
      const mockFile = {
        filename: 'fatura.csv',
        mimetype: 'text/csv',
        toBuffer: jest.fn().mockResolvedValue(Buffer.from('csv-content')),
      };
      mockRequest.file = jest.fn().mockResolvedValue(mockFile);
      mockInvoiceService.parseInvoice.mockResolvedValue({
        fileName: 'fatura.csv',
        totalFound: 0,
        transactions: [],
      });

      await InvoiceController.parse(mockRequest, mockReply);

      expect(mockInvoiceService.parseInvoice).toHaveBeenCalledWith(
        'user-1',
        expect.any(Buffer),
        'text/csv',
        'fatura.csv'
      );
    });
  });
});
