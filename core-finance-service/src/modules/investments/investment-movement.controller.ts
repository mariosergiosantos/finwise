import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { idParamSchema } from '../../lib/schemas';
import {
  createInvestmentMovementSchema,
  investmentMovementParamsSchema,
} from './investment-movement.schema';
import { investmentMovementService } from './investment-movement.service';

const MESSAGES = {
  notFound: { status: 404, message: 'Investimento ou movimento não encontrado.' },
  readOnly: { status: 409, message: 'Posição conectada ao banco: atualizada pela sincronização.' },
  notActive: { status: 409, message: 'Só é possível movimentar uma posição ativa.' },
  insufficient: { status: 400, message: 'O valor passa do valor atual da posição.' },
  invalidAccount: { status: 400, message: 'Escolha uma conta corrente, poupança, carteira ou de investimentos sua.' },
  connectedAccount: { status: 400, message: 'Contas conectadas ao banco não aceitam lançamento manual.' },
  conflict: { status: 409, message: 'Exclua antes os movimentos posteriores deste investimento.' },
} as const;

function problem(reply: FastifyReply, result: object): FastifyReply | null {
  for (const key of Object.keys(MESSAGES) as Array<keyof typeof MESSAGES>) {
    if (key in result) return reply.status(MESSAGES[key].status).send({ message: MESSAGES[key].message });
  }
  return null;
}

export class InvestmentMovementController {
  static async list(request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>, reply: FastifyReply) {
    const { id } = idParamSchema.parse(request.params);
    const result = await investmentMovementService.listMovements(request.user.sub, id);
    return problem(reply, result) ?? reply.send(result);
  }

  static async create(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema>; Body: z.infer<typeof createInvestmentMovementSchema> }>,
    reply: FastifyReply,
  ) {
    const { id } = idParamSchema.parse(request.params);
    const body = createInvestmentMovementSchema.parse(request.body);

    const result = await investmentMovementService.addMovement(request.user.sub, id, {
      kind: body.kind,
      amount: body.amount,
      occurredAt: body.occurred_at ? new Date(body.occurred_at) : undefined,
      note: body.note ?? undefined,
      accountId: body.account_id ?? undefined,
    });

    return problem(reply, result) ?? reply.status(201).send(result);
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof investmentMovementParamsSchema> }>,
    reply: FastifyReply,
  ) {
    const { id, movementId } = investmentMovementParamsSchema.parse(request.params);
    const result = await investmentMovementService.deleteMovement(request.user.sub, movementId, id);
    return problem(reply, result) ?? reply.status(204).send();
  }
}
