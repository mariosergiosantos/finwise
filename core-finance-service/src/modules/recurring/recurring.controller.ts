import type { FastifyReply, FastifyRequest } from 'fastify';
import { createRecurringSchema, recurringParamsSchema, updateRecurringSchema } from './recurring.schema';
import { recurringService } from './recurring.service';

export class RecurringController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    return reply.send(await recurringService.list(userId));
  }

  static async create(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const result = await recurringService.create(userId, createRecurringSchema.parse(request.body));
    if ('limitReached' in result) {
      const message = result.remaining > 0
        ? `Este lancamento geraria mais transacoes do que as ${result.remaining} que restam no limite do mes.`
        : `Limite de ${result.limit} transacoes por mes atingido no plano atual.`;

      return reply.status(402).send({
        message,
        featureKey: result.featureKey,
        current: result.current,
        limit: result.limit,
        upgradeHint: 'Faca upgrade para o plano Pro em GET /plans.',
      });
    }
    return reply.status(201).send(result);
  }

  static async update(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = recurringParamsSchema.parse(request.params);
    const { active } = updateRecurringSchema.parse(request.body);

    const result = await recurringService.setActive(userId, id, active);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Lancamento nao encontrado.' });
    }
    if ('installments' in result) {
      return reply.status(409).send({ message: 'Parcelamento nao pode ser pausado. Exclua-o se a compra foi cancelada.' });
    }
    return reply.send(result.rule);
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = recurringParamsSchema.parse(request.params);

    const result = await recurringService.delete(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Lancamento nao encontrado.' });
    }
    return reply.status(204).send();
  }
}
