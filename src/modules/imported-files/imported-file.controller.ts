import type { FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../../lib/prisma';
import { z } from 'zod';

const createImportedFileSchema = z.object({
  fileName: z.string(),
  fileType: z.string().optional(),
  bank: z.string().optional(),
  totalAmount: z.number().optional(),
  transactionsCount: z.number().optional(),
  referenceMonth: z.number().optional(),
  referenceYear: z.number().optional(),
});

export class ImportedFileController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const files = await prisma.importedFile.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const result = files.map(f => ({
      ...f,
      totalAmount: f.totalAmount ? Number(f.totalAmount) : 0,
    }));

    return reply.send(result);
  }

  static async create(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const data = createImportedFileSchema.parse(request.body);

    const file = await prisma.importedFile.create({
      data: {
        userId,
        fileName: data.fileName,
        fileType: data.fileType,
        bank: data.bank,
        totalAmount: data.totalAmount || 0,
        transactionsCount: data.transactionsCount || 0,
        referenceMonth: data.referenceMonth,
        referenceYear: data.referenceYear,
        status: 'completed'
      },
    });

    return reply.status(201).send({
      ...file,
      totalAmount: Number(file.totalAmount),
    });
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);

    const file = await prisma.importedFile.findUnique({
      where: { id, userId }
    });

    if (!file) {
      return reply.status(404).send({ message: 'Imported file not found' });
    }

    await prisma.importedFile.delete({
      where: { id }
    });

    return reply.status(204).send();
  }
}
