import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolveDataScope } from '../../lib/data-scope';
import { netWorthHistoryQuerySchema } from './net-worth.schema';
import { netWorthService } from './net-worth.service';

export class NetWorthController {
  static async getHistory(request: FastifyRequest, reply: FastifyReply) {
    const { scope, months } = netWorthHistoryQuerySchema.parse(request.query ?? {});
    // Fora do try: 403/503 de escopo nao podem virar 500.
    const dataScope = await resolveDataScope((request.user as { sub: string }).sub, scope);
    try {
      return reply.send(await netWorthService.history(dataScope, months));
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ message: 'Error fetching net worth history' });
    }
  }
}
