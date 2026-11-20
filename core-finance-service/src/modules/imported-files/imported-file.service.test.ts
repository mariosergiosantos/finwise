jest.mock('../../lib/prisma', () => ({
  prisma: {
    importedFile: {
      findMany: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
    },
    transaction: { findMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));
jest.mock('../transfer-detection/transfer-detection.service', () => ({
  transferDetectionService: { releasePartners: jest.fn() },
}));

import { prisma } from '../../lib/prisma';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { ImportedFileService } from './imported-file.service';

const service = new ImportedFileService();

describe('ImportedFileService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (prisma.$transaction as jest.Mock).mockImplementation(async (fn: (c: unknown) => unknown) => fn(prisma));
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (transferDetectionService.releasePartners as jest.Mock).mockResolvedValue(undefined);
  });

  describe('list', () => {
    it('escopa por userId, ordena desc e converte totalAmount', async () => {
      (prisma.importedFile.findMany as jest.Mock).mockResolvedValue([
        { id: 'f1', userId: 'user-1', fileName: 'a.csv', totalAmount: '100.5' },
        { id: 'f2', userId: 'user-1', fileName: 'b.csv', totalAmount: null },
      ]);

      const result = await service.list('user-1');

      expect(prisma.importedFile.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { createdAt: 'desc' },
      });
      expect(result[0].totalAmount).toBe(100.5);
      expect(result[1].totalAmount).toBe(0);
    });
  });

  describe('create', () => {
    it('aplica defaults e status completed', async () => {
      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'f1', totalAmount: '0' });
      await service.create('user-1', { fileName: 'a.csv' });
      expect(prisma.importedFile.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          fileName: 'a.csv',
          fileType: undefined,
          bank: undefined,
          totalAmount: 0,
          transactionsCount: 0,
          referenceMonth: undefined,
          referenceYear: undefined,
          status: 'completed',
        },
      });
    });

    it('preserva valores informados e converte totalAmount no retorno', async () => {
      (prisma.importedFile.create as jest.Mock).mockResolvedValue({ id: 'f1', totalAmount: '250.75' });
      const result = await service.create('user-1', {
        fileName: 'x.pdf',
        fileType: 'pdf',
        bank: 'Nubank',
        totalAmount: 250.75,
        transactionsCount: 4,
        referenceMonth: 5,
        referenceYear: 2026,
      });
      expect(result.totalAmount).toBe(250.75);
      expect((prisma.importedFile.create as jest.Mock).mock.calls[0][0].data).toMatchObject({
        bank: 'Nubank',
        transactionsCount: 4,
      });
    });
  });

  describe('delete', () => {
    it('retorna notFound quando arquivo não existe', async () => {
      (prisma.importedFile.findFirst as jest.Mock).mockResolvedValue(null);
      const result = await service.delete('user-1', 'f1');
      expect(result).toEqual({ notFound: true });
      expect(prisma.importedFile.delete).not.toHaveBeenCalled();
    });

    it('deleta e retorna ok', async () => {
      (prisma.importedFile.findFirst as jest.Mock).mockResolvedValue({ id: 'f1' });
      (prisma.importedFile.delete as jest.Mock).mockResolvedValue({});
      const result = await service.delete('user-1', 'f1');
      expect(prisma.importedFile.delete).toHaveBeenCalledWith({ where: { id: 'f1' } });
      expect(result).toEqual({ ok: true });
    });

    it('antes da cascata solta a parceira de par detectado das transações do arquivo (mesma transação)', async () => {
      (prisma.importedFile.findFirst as jest.Mock).mockResolvedValue({ id: 'f1' });
      (prisma.importedFile.delete as jest.Mock).mockResolvedValue({});
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ id: 't1' }, { id: 't2' }]);
      const release = transferDetectionService.releasePartners as jest.Mock;

      await service.delete('user-1', 'f1');

      expect(prisma.transaction.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', importedFileId: 'f1' },
        select: { id: true },
      });
      expect(release).toHaveBeenCalledWith('user-1', ['t1', 't2'], prisma);
      expect(release.mock.invocationCallOrder[0]).toBeLessThan(
        (prisma.importedFile.delete as jest.Mock).mock.invocationCallOrder[0],
      );
    });

    it('falha ao soltar a parceira não apaga o arquivo', async () => {
      (prisma.importedFile.findFirst as jest.Mock).mockResolvedValue({ id: 'f1' });
      (transferDetectionService.releasePartners as jest.Mock).mockRejectedValue(new Error('db'));
      await expect(service.delete('user-1', 'f1')).rejects.toThrow('db');
      expect(prisma.importedFile.delete).not.toHaveBeenCalled();
    });
  });
});
