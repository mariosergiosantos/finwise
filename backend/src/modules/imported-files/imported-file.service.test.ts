import { ImportedFileService } from './imported-file.service';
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

describe('ImportedFileService', () => {
  const service = new ImportedFileService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('list', () => {
    it('should return files with totalAmount converted to number', async () => {
      const mockFiles = [
        { id: MOCK_ID, fileName: 'extrato.pdf', totalAmount: 1500, createdAt: new Date(), userId: 'user-1', status: 'completed' },
        { id: MOCK_ID, fileName: 'fatura.pdf', totalAmount: 2500, createdAt: new Date(), userId: 'user-1', status: 'completed' },
      ];

      (prisma.importedFile.findMany as jest.Mock).mockResolvedValue(mockFiles);

      const result = await service.list('user-1');

      expect(prisma.importedFile.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { createdAt: 'desc' },
      });
      expect(result[0].totalAmount).toBe(1500);
      expect(result[1].totalAmount).toBe(2500);
    });

    it('should return totalAmount as 0 when value is null', async () => {
      const mockFiles = [
        { id: MOCK_ID, fileName: 'extrato.pdf', totalAmount: null, createdAt: new Date(), userId: 'user-1', status: 'completed' },
      ];

      (prisma.importedFile.findMany as jest.Mock).mockResolvedValue(mockFiles);

      const result = await service.list('user-1');

      expect(result[0].totalAmount).toBe(0);
    });

    it('should return empty array when no files exist', async () => {
      (prisma.importedFile.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.list('user-1');

      expect(result).toEqual([]);
    });
  });

  describe('create', () => {
    it('should create file with status completed and convert totalAmount', async () => {
      const mockCreated = {
        id: MOCK_ID,
        fileName: 'extrato.pdf',
        fileType: 'application/pdf',
        bank: 'Nubank',
        totalAmount: 2500,
        transactionsCount: 10,
        referenceMonth: 5,
        referenceYear: 2026,
        status: 'completed',
        userId: 'user-1',
        createdAt: new Date(),
      };

      (prisma.importedFile.create as jest.Mock).mockResolvedValue(mockCreated);

      const result = await service.create('user-1', {
        fileName: 'extrato.pdf',
        fileType: 'application/pdf',
        bank: 'Nubank',
        totalAmount: 2500,
        transactionsCount: 10,
        referenceMonth: 5,
        referenceYear: 2026,
      });

      expect(prisma.importedFile.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          fileName: 'extrato.pdf',
          fileType: 'application/pdf',
          bank: 'Nubank',
          totalAmount: 2500,
          transactionsCount: 10,
          referenceMonth: 5,
          referenceYear: 2026,
          status: 'completed',
        },
      });
      expect(result.totalAmount).toBe(2500);
      expect(result.status).toBe('completed');
    });

    it('should default totalAmount and transactionsCount to 0 when not provided', async () => {
      const mockCreated = {
        id: MOCK_ID,
        fileName: 'extrato.pdf',
        totalAmount: 0,
        transactionsCount: 0,
        status: 'completed',
        userId: 'user-1',
        createdAt: new Date(),
      };

      (prisma.importedFile.create as jest.Mock).mockResolvedValue(mockCreated);

      await service.create('user-1', { fileName: 'extrato.pdf' });

      expect(prisma.importedFile.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            totalAmount: 0,
            transactionsCount: 0,
            status: 'completed',
          }),
        })
      );
    });
  });

  describe('delete', () => {
    it('should return { ok: true } when file exists and is deleted', async () => {
      const mockFile = { id: MOCK_ID, userId: 'user-1', fileName: 'extrato.pdf' };

      (prisma.importedFile.findUnique as jest.Mock).mockResolvedValue(mockFile);
      (prisma.importedFile.delete as jest.Mock).mockResolvedValue(mockFile);

      const result = await service.delete('user-1', MOCK_ID);

      expect(prisma.importedFile.findUnique).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: 'user-1' },
      });
      expect(prisma.importedFile.delete).toHaveBeenCalledWith({ where: { id: MOCK_ID } });
      expect(result).toEqual({ ok: true });
    });

    it('should return { notFound: true } when file does not exist', async () => {
      (prisma.importedFile.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.delete('user-1', MOCK_ID);

      expect(prisma.importedFile.delete).not.toHaveBeenCalled();
      expect(result).toEqual({ notFound: true });
    });
  });
});
