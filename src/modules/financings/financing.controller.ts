import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { listFinancingsSchema, financingSchema, updateFinancingSchema } from './financing.schema';
import { idParamSchema } from '../../lib/schemas';
import { financingService } from './financing.service';

export class FinancingController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listFinancingsSchema> }>,
    reply: FastifyReply,
  ) {
    const { page, limit, type, status } = listFinancingsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };

    const result = await financingService.list(userId, { page, limit, type, status });
    return reply.send(result);
  }

  static async getById(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const data = await financingService.getById(id, userId);
    if (!data) return reply.status(404).send({ message: 'Financing not found' });

    return reply.send(data);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof financingSchema> }>,
    reply: FastifyReply,
  ) {
    const body = financingSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    const data = await financingService.create(userId, body);
    return reply.status(201).send(data);
  }

  static async update(
    request: FastifyRequest<{
      Params: z.infer<typeof idParamSchema>;
      Body: z.infer<typeof updateFinancingSchema>;
    }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const body = updateFinancingSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    const result = await financingService.update(id, userId, body);
    if ('notFound' in result) return reply.status(404).send({ message: 'Financing not found' });

    return reply.send(result);
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const result = await financingService.delete(id, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Financing not found' });

    return reply.status(204).send();
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const result = await financingService.summary(userId);
    return reply.send(result);
  }

  static async payInstallment(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const result = await financingService.payInstallment(id, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Financing not found' });

    return reply.send(result);
  }
}
