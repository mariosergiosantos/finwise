import { ImportedFileController } from './imported-file.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    importedFile: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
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
        { id: MOCK_ID, fileName: 'fatura.pdf', totalAmount: null, createdAt: new Date() },
      ];

      (prisma.importedFile.findMany as jest.Mock).mockResolvedValue(mockFiles);

      await ImportedFileController.list(mockRequest, mockReply);

      expect(prisma.importedFile.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { createdAt: 'desc' },
      });
      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sent[0].totalAmount).toBe(1500);
      expect(sent[1].totalAmount).toBe(0);
    });

    it('should return empty array when no files exist', async () => {
      (prisma.importedFile.findMany as jest.Mock).mockResolvedValue([]);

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

      const mockCreated = { id: MOCK_ID, ...fileData, status: 'completed', userId: 'user-1', totalAmount: 2500 };

      (prisma.importedFile.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = fileData;

      await ImportedFileController.create(mockRequest, mockReply);

      expect(prisma.importedFile.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user-1',
            fileName: 'extrato.pdf',
            status: 'completed',
          }),
        })
      );
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ fileName: 'extrato.pdf', totalAmount: 2500 })
      );
    });

    it('should default totalAmount and transactionsCount to 0 when not provided', async () => {
      const fileData = { fileName: 'extrato.pdf' };
      const mockCreated = { id: MOCK_ID, fileName: 'extrato.pdf', totalAmount: 0, transactionsCount: 0, status: 'completed', userId: 'user-1' };

      (prisma.importedFile.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = fileData;

      await ImportedFileController.create(mockRequest, mockReply);

      expect(prisma.importedFile.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ totalAmount: 0, transactionsCount: 0 }),
        })
      );
    });
  });

  describe('delete', () => {
    it('should delete an imported file and return 204', async () => {
      const mockFile = { id: MOCK_ID, userId: 'user-1', fileName: 'extrato.pdf' };

      (prisma.importedFile.findUnique as jest.Mock).mockResolvedValue(mockFile);
      (prisma.importedFile.delete as jest.Mock).mockResolvedValue(mockFile);
      mockRequest.params = { id: MOCK_ID };

      await ImportedFileController.delete(mockRequest, mockReply);

      expect(prisma.importedFile.findUnique).toHaveBeenCalledWith({ where: { id: MOCK_ID, userId: 'user-1' } });
      expect(prisma.importedFile.delete).toHaveBeenCalledWith({ where: { id: MOCK_ID } });
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });

    it('should return 404 when file not found', async () => {
      (prisma.importedFile.findUnique as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_ID_999 };

      await ImportedFileController.delete(mockRequest, mockReply);

      expect(prisma.importedFile.delete).not.toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Imported file not found' });
    });
  });
});
