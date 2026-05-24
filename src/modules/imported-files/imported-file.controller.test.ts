import { ImportedFileController } from './imported-file.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { importedFileService } from './imported-file.service';

jest.mock('./imported-file.service', () => ({
  importedFileService: {
    list: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
  },
}));

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_ID_999 = '550e8400-e29b-41d4-a716-446655440999';

describe('ImportedFileController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('list', () => {
    it('should return all imported files for the user', async () => {
      const mockFiles = [
        { id: MOCK_ID, fileName: 'extrato.pdf', totalAmount: 1500, createdAt: new Date() },
        { id: MOCK_ID, fileName: 'fatura.pdf', totalAmount: 0, createdAt: new Date() },
      ];

      (importedFileService.list as jest.Mock).mockResolvedValue(mockFiles);

      await ImportedFileController.list(mockRequest, mockReply);

      expect(importedFileService.list).toHaveBeenCalledWith('user-1');
      expect(mockReply.send).toHaveBeenCalledWith(mockFiles);
    });

    it('should return empty array when no files exist', async () => {
      (importedFileService.list as jest.Mock).mockResolvedValue([]);

      await ImportedFileController.list(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith([]);
    });
  });

  describe('create', () => {
    it('should create an imported file record and return 201', async () => {
      const fileData = {
        fileName: 'extrato.pdf',
        fileType: 'application/pdf',
        bank: 'Nubank',
        totalAmount: 2500,
        transactionsCount: 10,
        referenceMonth: 5,
        referenceYear: 2026,
      };

      const mockCreated = { id: MOCK_ID, ...fileData, status: 'completed', userId: 'user-1' };

      (importedFileService.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = fileData;

      await ImportedFileController.create(mockRequest, mockReply);

      expect(importedFileService.create).toHaveBeenCalledWith('user-1', fileData);
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(mockCreated);
    });

    it('should default totalAmount and transactionsCount to 0 when not provided', async () => {
      const fileData = { fileName: 'extrato.pdf' };
      const mockCreated = { id: MOCK_ID, fileName: 'extrato.pdf', totalAmount: 0, transactionsCount: 0, status: 'completed', userId: 'user-1' };

      (importedFileService.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = fileData;

      await ImportedFileController.create(mockRequest, mockReply);

      expect(importedFileService.create).toHaveBeenCalledWith('user-1', fileData);
      expect(mockReply.status).toHaveBeenCalledWith(201);
    });
  });

  describe('delete', () => {
    it('should delete an imported file and return 204', async () => {
      (importedFileService.delete as jest.Mock).mockResolvedValue({ ok: true });
      mockRequest.params = { id: MOCK_ID };

      await ImportedFileController.delete(mockRequest, mockReply);

      expect(importedFileService.delete).toHaveBeenCalledWith('user-1', MOCK_ID);
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });

    it('should return 404 when file not found', async () => {
      (importedFileService.delete as jest.Mock).mockResolvedValue({ notFound: true });
      mockRequest.params = { id: MOCK_ID_999 };

      await ImportedFileController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Imported file not found' });
    });
  });
});
