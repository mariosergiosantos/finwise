import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolveDataScope, scopeQuerySchema } from '../../lib/data-scope';
import {
  accountParamsSchema,
  adjustBalanceSchema,
  createAccountSchema,
  listAccountsQuerySchema,
  updateAccountSchema,
} from './account.schema';
import { accountService, type LimitReachedResult } from './account.service';

/** Corpo do 402 de `accounts_active`: o mesmo ao criar e ao desarquivar. */
function limitReachedBody(result: LimitReachedResult) {
  return {
    message: `Limite de ${result.limit} contas ativas atingido no plano atual.`,
    featureKey: result.featureKey,
    current: result.current,
    limit: result.limit,
    upgradeHint: 'Faca upgrade para o plano Pro em GET /plans.',
  };
}

export class AccountController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { includeArchived, scope } = listAccountsQuerySchema.parse(request.query);

    const result = await accountService.list(await resolveDataScope(userId, scope), includeArchived);
    return reply.send(result);
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { scope } = scopeQuerySchema.parse(request.query ?? {});
    const result = await accountService.getSummary(await resolveDataScope(userId, scope));
    return reply.send(result);
  }

  static async create(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const data = createAccountSchema.parse(request.body);

    const result = await accountService.create(userId, data);

    if ('invalidOpeningBalance' in result) {
      return reply.status(400).send({ message: 'Cartao de credito nao aceita saldo informado: o valor dele e a divida.' });
    }

    if ('limitReached' in result) {
      return reply.status(402).send(limitReachedBody(result));
    }

    return reply.status(201).send(result);
  }

  static async update(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = accountParamsSchema.parse(request.params);
    const data = updateAccountSchema.parse(request.body);

    const result = await accountService.update(userId, id, data);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Conta nao encontrada.' });
    }

    if ('hasInvestments' in result) {
      return reply.status(409).send({
        message: 'Esta conta tem investimentos atrelados. Mova ou exclua os investimentos antes de mudar o tipo dela.',
      });
    }

    if ('investmentsUnavailable' in result) {
      return reply.status(503).send({
        message: 'Nao foi possivel verificar os investimentos desta conta agora. Tente novamente em instantes.',
      });
    }

    return reply.send(result);
  }

  static async adjustBalance(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = accountParamsSchema.parse(request.params);
    const data = adjustBalanceSchema.parse(request.body);

    const result = await accountService.adjustBalance(userId, id, data);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Conta nao encontrada.' });
    }

    if ('notAdjustable' in result) {
      const reasons = {
        connected: 'Conta conectada: o saldo vem do banco.',
        credit_card: 'Cartao de credito nao tem saldo para ajustar: o valor dele e a divida.',
        archived: 'Conta arquivada: reative-a antes de ajustar o saldo.',
      } as const;
      return reply.status(409).send({ message: reasons[result.notAdjustable] });
    }

    return reply.send(result);
  }

  static async archive(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = accountParamsSchema.parse(request.params);

    const result = await accountService.archive(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Conta nao encontrada.' });
    }

    return reply.send(result);
  }

  static async unarchive(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = accountParamsSchema.parse(request.params);

    const result = await accountService.unarchive(userId, id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Conta nao encontrada.' });
    }

    if ('limitReached' in result) {
      return reply.status(402).send(limitReachedBody(result));
    }

    return reply.send(result);
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = accountParamsSchema.parse(request.params);

    const result = await accountService.delete(userId, id);

    if ('readOnly' in result) {
      return reply.status(409).send({ message: 'Conta conectada: desconecte o banco para remove-la.' });
    }

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Conta nao encontrada.' });
    }

    if ('conflict' in result) {
      return reply.status(409).send({
        message: 'Conta possui transacoes vinculadas. Arquive a conta em vez de exclui-la.',
      });
    }

    if ('hasInvestments' in result) {
      return reply.status(409).send({
        message: 'Esta conta tem investimentos atrelados. Mova ou exclua os investimentos antes de exclui-la.',
      });
    }

    if ('investmentsUnavailable' in result) {
      return reply.status(503).send({
        message: 'Nao foi possivel verificar os investimentos desta conta agora. Tente novamente em instantes.',
      });
    }

    return reply.status(204).send();
  }
}
