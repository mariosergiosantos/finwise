import { prisma } from '../../lib/prisma';
import { coreFinanceServiceSyncClient } from '../../lib/core-finance-service-sync.client';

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

    return files.map(f => ({
      ...f,
      totalAmount: f.totalAmount ? Number(f.totalAmount) : 0,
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

    await coreFinanceServiceSyncClient.syncImportedFile({
      id: file.id,
      userId: file.userId,
      fileName: file.fileName,
      fileType: file.fileType ?? null,
      bank: file.bank ?? null,
      totalAmount: Number(file.totalAmount),
      transactionsCount: file.transactionsCount ?? 0,
      referenceMonth: file.referenceMonth ?? null,
      referenceYear: file.referenceYear ?? null,
      status: file.status,
      createdAt: file.createdAt,
    });

    return {
      ...file,
      totalAmount: Number(file.totalAmount),
    };
  }

  async delete(userId: string, id: string): Promise<{ ok: true } | { notFound: true }> {
    const file = await prisma.importedFile.findUnique({
      where: { id, userId },
    });

    if (!file) {
      return { notFound: true };
    }

    await prisma.importedFile.delete({
      where: { id },
    });

    await coreFinanceServiceSyncClient.deleteImportedFile(id);

    return { ok: true };
  }
}

export const importedFileService = new ImportedFileService();
