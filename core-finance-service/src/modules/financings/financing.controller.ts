import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { resolveDataScope, scopeQuerySchema } from '../../lib/data-scope';
import { idParamSchema } from '../../lib/schemas';
import {
  INSTALLMENTS_ABOVE_TOTAL_MESSAGE,
  OUTSTANDING_ABOVE_TOTAL_MESSAGE,
  financingSchema,
  listFinancingsSchema,
  updateFinancingBalanceSchema,
  updateFinancingSchema,
} from './financing.schema';
import { financingService } from './financing.service';

export class FinancingController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listFinancingsSchema> }>,
    reply: FastifyReply,
  ) {
    const filters = listFinancingsSchema.parse(request.query);
    const result = await financingService.list(await resolveDataScope(request.user.sub, filters.scope), filters);
    return reply.send(result);
  }

  static async getById(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const result = await financingService.getById(id, request.user.sub);

    if (!result) {
      return reply.status(404).send({ message: 'Financing not found' });
    }

    return reply.send(result);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof financingSchema> }>,
    reply: FastifyReply,
  ) {
    const body = financingSchema.parse(request.body);
    const result = await financingService.create(request.user.sub, body);
    return reply.status(201).send(result);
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
    const result = await financingService.update(id, request.user.sub, body);

    if ('invalidInstallments' in result) {
      return reply.status(400).send({ message: INSTALLMENTS_ABOVE_TOTAL_MESSAGE });
    }

    if ('invalidOutstanding' in result) {
      return reply.status(400).send({ message: OUTSTANDING_ABOVE_TOTAL_MESSAGE });
    }

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Financing not found' });
    }

    return reply.send(result);
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const result = await financingService.delete(id, request.user.sub);

    if ('readOnly' in result) {
      return reply.status(409).send({ message: 'Posicao conectada ao banco: atualizada pela sincronizacao.' });
    }

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Financing not found' });
    }

    return reply.status(204).send();
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const { scope } = scopeQuerySchema.parse(request.query ?? {});
    const result = await financingService.summary(await resolveDataScope(request.user.sub, scope));
    return reply.send(result);
  }

  static async updateBalance(
    request: FastifyRequest<{
      Params: z.infer<typeof idParamSchema>;
      Body: z.infer<typeof updateFinancingBalanceSchema>;
    }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const body = updateFinancingBalanceSchema.parse(request.body);
    const result = await financingService.updateBalance(id, request.user.sub, body);

    if ('readOnly' in result) {
      return reply.status(409).send({ message: 'Posicao conectada ao banco: atualizada pela sincronizacao.' });
    }

    if ('invalidInstallments' in result) {
      return reply.status(400).send({ message: INSTALLMENTS_ABOVE_TOTAL_MESSAGE });
    }

    if ('invalidOutstanding' in result) {
      return reply.status(400).send({ message: OUTSTANDING_ABOVE_TOTAL_MESSAGE });
    }

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Financing not found' });
    }

    return reply.send(result);
  }
}
