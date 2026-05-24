import type { FastifyReply, FastifyRequest } from 'fastify';
import { upsertBudgetSchema, budgetParamsSchema } from './budget.schema';
import { budgetService } from './budget.service';
import { FEATURE_KEYS } from '../../lib/feature-keys';

export class BudgetController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const result = await budgetService.list(userId);

    return reply.send(result);
  }

  static async upsert(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { categoryId, monthlyLimit, month, year } = upsertBudgetSchema.parse(request.body);

    const result = await budgetService.upsert(userId, { categoryId, monthlyLimit, month, year });

    if ('limitReached' in result) {
      return reply.status(402).send({
        message: `Limite de ${result.limit} orçamentos ativos atingido no plano atual.`,
        featureKey: result.featureKey,
        current: result.current,
        limit: result.limit,
        upgradeHint: 'Faça upgrade para o plano Pro em GET /plans.',
      });
    }

    return reply.send(result);
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = budgetParamsSchema.parse(request.params);

    const result = await budgetService.delete(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Orçamento não encontrado.' });
    }

    return reply.status(204).send();
  }
}
