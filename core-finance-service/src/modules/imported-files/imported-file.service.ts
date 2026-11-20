import { prisma } from '../../lib/prisma';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';

export interface ImportedFileDto {
  id: string;
  userId: string;
  fileName: string;
  fileType?: string | null;
  bank?: string | null;
  totalAmount: number;
  transactionsCount?: number | null;
  referenceMonth?: number | null;
  referenceYear?: number | null;
  status: string;
  createdAt: Date;
}

export interface CreateImportedFileDto {
  fileName: string;
  fileType?: string;
  bank?: string;
  totalAmount?: number;
  transactionsCount?: number;
  referenceMonth?: number;
  referenceYear?: number;
}

export class ImportedFileService {
  async list(userId: string): Promise<ImportedFileDto[]> {
    const files = await prisma.importedFile.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return files.map((file) => ({
      ...file,
      totalAmount: file.totalAmount ? Number(file.totalAmount) : 0,
    }));
  }

  async create(userId: string, data: CreateImportedFileDto): Promise<ImportedFileDto> {
    const file = await prisma.importedFile.create({
      data: {
        userId,
        fileName: data.fileName,
        fileType: data.fileType,
        bank: data.bank,
        totalAmount: data.totalAmount ?? 0,
        transactionsCount: data.transactionsCount ?? 0,
        referenceMonth: data.referenceMonth,
        referenceYear: data.referenceYear,
        status: 'completed',
      },
    });

    return {
      ...file,
      totalAmount: Number(file.totalAmount),
    };
  }

  async delete(userId: string, id: string): Promise<{ ok: true } | { notFound: true }> {
    const file = await prisma.importedFile.findFirst({
      where: { id, userId },
    });

    if (!file) {
      return { notFound: true };
    }

    // A cascata apaga as transacoes do arquivo sem passar pelo unflagPair: antes, devolve aos totais a parceira
    // de par detectado (linha importada com conta pode ser pareada), na mesma transacao.
    await prisma.$transaction(async (tx) => {
      const doomed = await tx.transaction.findMany({ where: { userId, importedFileId: id }, select: { id: true } });
      await transferDetectionService.releasePartners(userId, doomed.map((row) => row.id), tx);
      await tx.importedFile.delete({
        where: { id },
      });
    });

    return { ok: true };
  }
}

export const importedFileService = new ImportedFileService();
