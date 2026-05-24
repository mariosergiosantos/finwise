import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { importedFileService } from './imported-file.service';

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
    const result = await importedFileService.list(userId);
    return reply.send(result);
  }

  static async create(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const data = createImportedFileSchema.parse(request.body);
    const file = await importedFileService.create(userId, data);
    return reply.status(201).send(file);
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);

    const result = await importedFileService.delete(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Imported file not found' });
    }

    return reply.status(204).send();
  }
}
