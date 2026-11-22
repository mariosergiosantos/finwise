import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolveDataScope, scopeQuerySchema } from '../../lib/data-scope';
import {
  GOAL_DATES_MESSAGE,
  createGoalContributionSchema,
  createGoalSchema,
  goalContributionParamsSchema,
  goalParamsSchema,
  listGoalsQuerySchema,
  updateGoalSchema,
} from './goal.schema';
import { goalService, type LimitReachedResult } from './goal.service';

/** Corpo do 402 de `goals_active`: o mesmo ao criar e ao desarquivar. */
function limitReachedBody(result: LimitReachedResult) {
  return {
    message: `Limite de ${result.limit} metas ativas atingido no plano atual.`,
    featureKey: result.featureKey,
    current: result.current,
    limit: result.limit,
    upgradeHint: 'Faca upgrade para o plano Pro em GET /plans.',
  };
}

export class GoalController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { status, includeArchived, scope } = listGoalsQuerySchema.parse(request.query);

    const result = await goalService.list(await resolveDataScope(userId, scope), status, includeArchived);
    return reply.send(result);
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { scope } = scopeQuerySchema.parse(request.query ?? {});
    const result = await goalService.getSummary(await resolveDataScope(userId, scope));
    return reply.send(result);
  }

  static async getById(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = goalParamsSchema.parse(request.params);
    const { scope } = scopeQuerySchema.parse(request.query ?? {});

    const result = await goalService.getById(await resolveDataScope(userId, scope), id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Meta nao encontrada.' });
    }

    return reply.send(result);
  }

  static async create(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const data = createGoalSchema.parse(request.body);

    const result = await goalService.create(userId, data);

    if ('invalidDates' in result) {
      return reply.status(400).send({ message: GOAL_DATES_MESSAGE });
    }

    if ('limitReached' in result) {
      return reply.status(402).send(limitReachedBody(result));
    }

    return reply.status(201).send(result);
  }

  static async update(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = goalParamsSchema.parse(request.params);
    const data = updateGoalSchema.parse(request.body);

    const result = await goalService.update(userId, id, data);

    if ('invalidDates' in result) {
      return reply.status(400).send({ message: GOAL_DATES_MESSAGE });
    }

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Meta nao encontrada.' });
    }

    return reply.send(result);
  }

  static async complete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = goalParamsSchema.parse(request.params);

    const result = await goalService.complete(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Meta nao encontrada.' });
    }

    return reply.send(result);
  }

  static async archive(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = goalParamsSchema.parse(request.params);

    const result = await goalService.archive(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Meta nao encontrada.' });
    }

    return reply.send(result);
  }

  static async unarchive(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = goalParamsSchema.parse(request.params);

    const result = await goalService.unarchive(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Meta nao encontrada.' });
    }

    if ('limitReached' in result) {
      return reply.status(402).send(limitReachedBody(result));
    }

    return reply.send(result);
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = goalParamsSchema.parse(request.params);

    const result = await goalService.delete(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Meta nao encontrada.' });
    }

    return reply.status(204).send();
  }

  static async addContribution(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = goalParamsSchema.parse(request.params);
    const data = createGoalContributionSchema.parse(request.body);

    const result = await goalService.addContribution(userId, id, data);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Meta nao encontrada.' });
    }

    if ('conflict' in result) {
      return reply.status(409).send({
        message: 'Esta meta calcula o progresso automaticamente a partir das transacoes e nao aceita aportes manuais.',
      });
    }

    if ('invalidAccount' in result) {
      return reply.status(400).send({ message: 'A conta de origem do aporte precisa ser diferente da conta da meta.' });
    }

    if ('connectedAccount' in result) {
      return reply.status(409).send({
        message: 'Contas conectadas ao banco nao aceitam movimento manual: o saldo vem do banco. Registre o aporte sem conta de origem.',
      });
    }

    if ('investmentAccount' in result) {
      return reply.status(400).send({
        message: 'O caixa da corretora nao pode ser a origem de um aporte em meta: esse dinheiro ja foi contado quando foi transferido para a corretora. Escolha outra conta ou registre o aporte sem conta de origem.',
      });
    }

    return reply.status(201).send(result);
  }

  static async deleteContribution(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id, contributionId } = goalContributionParamsSchema.parse(request.params);

    const result = await goalService.deleteContribution(userId, id, contributionId);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Aporte nao encontrado.' });
    }

    return reply.status(204).send();
  }
}
