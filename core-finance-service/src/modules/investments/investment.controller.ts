import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { resolveDataScope } from '../../lib/data-scope';
import { idParamSchema } from '../../lib/schemas';
import {
  investmentSchema,
  listInvestmentsSchema,
  summaryInvestmentsSchema,
  updateInvestmentSchema,
} from './investment.schema';
import { investmentService } from './investment.service';

export class InvestmentController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listInvestmentsSchema> }>,
    reply: FastifyReply,
  ) {
    const filters = listInvestmentsSchema.parse(request.query);
    const userId = request.user.sub;

    const result = await investmentService.list(await resolveDataScope(userId, filters.scope), filters);
    return reply.send(result);
  }

  static async getById(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const result = await investmentService.getById(id, request.user.sub);

    if (!result) {
      return reply.status(404).send({ message: 'Investment not found' });
    }

    return reply.send(result);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof investmentSchema> }>,
    reply: FastifyReply,
  ) {
    const body = investmentSchema.parse(request.body);
    const result = await investmentService.create(request.user.sub, body);
    return reply.status(201).send(result);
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
    const result = await investmentService.update(id, request.user.sub, body);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Investment not found' });
    }

    return reply.send(result);
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const result = await investmentService.delete(id, request.user.sub);

    if ('readOnly' in result) {
      return reply.status(409).send({ message: 'Posicao conectada ao banco: atualizada pela sincronizacao.' });
    }

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Investment not found' });
    }

    return reply.status(204).send();
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const { scope, ...filters } = summaryInvestmentsSchema.parse(request.query ?? {});
    const result = await investmentService.summary(await resolveDataScope(request.user.sub, scope), filters);
    return reply.send(result);
  }
}
