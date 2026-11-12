import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { getOpenFinance } from './open-finance.container';
import {
  confirmConnectionSchema,
  connectTokenSchema,
  idParamsSchema,
  removeConnectionQuerySchema,
  userParamsSchema,
} from './open-finance.schema';

const WEBHOOK_SECRET_HEADER = 'x-pluggy-webhook-secret';
const CONNECTION_NOT_FOUND = 'Conexao nao encontrada.';

function userIdOf(request: FastifyRequest): string {
  return (request.user as { sub: string }).sub;
}

export class OpenFinanceController {
  static async webhook(request: FastifyRequest, reply: FastifyReply) {
    const secret = request.headers[WEBHOOK_SECRET_HEADER];
    const outcome = await getOpenFinance().webhook.receive(
      Array.isArray(secret) ? secret[0] : secret,
      request.body,
    );

    if (outcome === 'unauthorized') {
      return reply.status(401).send({ message: 'Nao autorizado.' });
    }

    return reply.send({ ok: true });
  }

  static async createConnectToken(request: FastifyRequest, reply: FastifyReply) {
    const { connectionId } = connectTokenSchema.parse(request.body);
    const result = await getOpenFinance().service.createConnectToken(userIdOf(request), connectionId);

    if ('upgradeRequired' in result) {
      return reply.status(402).send({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey: FEATURE_KEYS.OPEN_FINANCE_CONNECTIONS,
        upgradeHint: 'Veja os planos disponiveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
      });
    }

    if ('consentRequired' in result) {
      return reply.status(403).send({
        message: 'Autorize o compartilhamento de dados bancarios para conectar um banco.',
        code: 'OPEN_FINANCE_CONSENT_REQUIRED',
      });
    }

    if ('limitReached' in result) {
      return reply.status(402).send({
        message: `Limite de ${result.limit} conexoes bancarias atingido no plano atual.`,
        featureKey: result.featureKey,
        current: result.current,
        limit: result.limit,
      });
    }

    if ('notFound' in result) {
      return reply.status(404).send({ message: CONNECTION_NOT_FOUND });
    }

    return reply.status(201).send(result);
  }

  static async confirmConnection(request: FastifyRequest, reply: FastifyReply) {
    const { itemId } = confirmConnectionSchema.parse(request.body);
    const result = await getOpenFinance().service.confirmConnection(userIdOf(request), itemId);

    if ('limitReached' in result) {
      return reply.status(402).send({
        message: `Limite de ${result.limit} conexoes bancarias atingido no plano atual.`,
        featureKey: result.featureKey,
        current: result.current,
        limit: result.limit,
      });
    }

    if ('notFound' in result) {
      return reply.status(404).send({ message: CONNECTION_NOT_FOUND });
    }

    return reply.status(201).send({ id: result.id, connectorName: result.connectorName, status: result.status });
  }

  static async list(request: FastifyRequest, reply: FastifyReply) {
    return reply.send(await getOpenFinance().service.list(userIdOf(request)));
  }

  static async requestSync(request: FastifyRequest, reply: FastifyReply) {
    const { id } = idParamsSchema.parse(request.params);
    const result = await getOpenFinance().service.requestSync(userIdOf(request), id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: CONNECTION_NOT_FOUND });
    }

    if ('reconnectRequired' in result) {
      return reply.status(409).send({
        message: 'Reconecte o banco para voltar a atualizar.',
        code: 'OPEN_FINANCE_RECONNECT_REQUIRED',
      });
    }

    if ('upgradeRequired' in result) {
      return reply.status(402).send({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey: FEATURE_KEYS.OPEN_FINANCE_CONNECTIONS,
      });
    }

    if ('consentRequired' in result) {
      return reply.status(403).send({
        message: 'Autorize o compartilhamento de dados bancarios para atualizar.',
        code: 'OPEN_FINANCE_CONSENT_REQUIRED',
      });
    }

    if ('tooSoon' in result) {
      return reply
        .status(429)
        .header('Retry-After', String(result.retryAfterSeconds))
        .send({
          message: 'Esta conexao foi atualizada ha pouco. Tente novamente mais tarde.',
          code: 'OPEN_FINANCE_SYNC_COOLDOWN',
          retryAfterSeconds: result.retryAfterSeconds,
        });
    }

    return reply.status(202).send({ bankRefresh: result.bankRefresh });
  }

  static async remove(request: FastifyRequest, reply: FastifyReply) {
    const { id } = idParamsSchema.parse(request.params);
    // A validacao da rota ja converteu para boolean: reprocessar aqui rejeitaria o valor.
    const { keepData } = request.query as z.output<typeof removeConnectionQuerySchema>;
    const result = await getOpenFinance().service.remove(userIdOf(request), id, keepData);

    if ('notFound' in result) {
      return reply.status(404).send({ message: CONNECTION_NOT_FOUND });
    }

    return reply.status(204).send();
  }

  static async listBills(request: FastifyRequest, reply: FastifyReply) {
    const { id } = idParamsSchema.parse(request.params);
    const result = await getOpenFinance().cards.listBills(userIdOf(request), id);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Conta nao encontrada.' });
    }

    return reply.send(result);
  }

  static async commitments(request: FastifyRequest, reply: FastifyReply) {
    return reply.send(await getOpenFinance().cards.getCommitments(userIdOf(request)));
  }

  static async revokeForUser(request: FastifyRequest, reply: FastifyReply) {
    const { userId } = userParamsSchema.parse(request.params);
    return reply.send(await getOpenFinance().service.revokeAllForUser(userId));
  }
}
