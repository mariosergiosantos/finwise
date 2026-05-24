import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  listInvestmentsSchema,
  investmentSchema,
  updateInvestmentSchema,
} from './investment.schema';
import { idParamSchema } from '../../lib/schemas';
import { investmentService } from './investment.service';

export class InvestmentController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listInvestmentsSchema> }>,
    reply: FastifyReply,
  ) {
    const { page, limit, type, status } = listInvestmentsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };

    const result = await investmentService.list(userId, { page, limit, type, status });
    return reply.send(result);
  }

  static async getById(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const data = await investmentService.getById(id, userId);
    if (!data) return reply.status(404).send({ message: 'Investment not found' });

    return reply.send(data);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof investmentSchema> }>,
    reply: FastifyReply,
  ) {
    const body = investmentSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    const data = await investmentService.create(userId, body);
    return reply.status(201).send(data);
  }

  static async update(
    request: FastifyRequest<{
      Params: z.infer<typeof idParamSchema>;
      Body: z.infer<typeof updateInvestmentSchema>;
    }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const body = updateInvestmentSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    const result = await investmentService.update(id, userId, body);
    if ('notFound' in result) return reply.status(404).send({ message: 'Investment not found' });

    return reply.send(result);
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const result = await investmentService.delete(id, userId);
    if ('notFound' in result) return reply.status(404).send({ message: 'Investment not found' });

    return reply.status(204).send();
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const result = await investmentService.summary(userId);
    return reply.send(result);
  }
}
