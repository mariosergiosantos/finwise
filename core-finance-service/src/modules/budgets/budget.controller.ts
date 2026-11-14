import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolveDataScope } from '../../lib/data-scope';
import { budgetParamsSchema, listBudgetsQuerySchema, upsertBudgetSchema } from './budget.schema';
import { budgetService } from './budget.service';

export class BudgetController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { scope, month, year } = listBudgetsQuerySchema.parse(request.query ?? {});
    const result = await budgetService.list(await resolveDataScope(userId, scope), month, year);
    return reply.send(result);
  }

  static async upsert(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { categoryId, monthlyLimit, month, year, sharedWithFamily } = upsertBudgetSchema.parse(request.body);

    const result = await budgetService.upsert(userId, { categoryId, monthlyLimit, month, year, sharedWithFamily });

    if ('limitReached' in result) {
      return reply.status(402).send({
        message: `Limite de ${result.limit} orcamentos ativos atingido no plano atual.`,
        featureKey: result.featureKey,
        current: result.current,
        limit: result.limit,
        upgradeHint: 'Faca upgrade para o plano Pro em GET /plans.',
      });
    }

    return reply.send(result);
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = budgetParamsSchema.parse(request.params);

    const result = await budgetService.delete(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Orcamento nao encontrado.' });
    }

    return reply.status(204).send();
  }
}
