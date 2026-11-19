import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolveDataScope } from '../../lib/data-scope';
import { scopeQuerySchema, suggestionParamsSchema } from './transfer-suggestions.schema';
import { transferDetectionService } from './transfer-detection.service';

const NOT_FOUND = { message: 'Sugestão não encontrada.' };
const CONFLICT = { message: 'Esta sugestão não pode mais ser aplicada.' };

/** Sugestoes sao do proprio usuario: so o escopo self enxerga ou altera dados. */
async function isSelfScope(userId: string, query: unknown): Promise<boolean> {
  const { scope } = scopeQuerySchema.parse(query ?? {});
  return (await resolveDataScope(userId, scope)).mode === 'self';
}

export class TransferSuggestionsController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    if (!(await isSelfScope(userId, request.query))) return reply.send({ data: [] });
    return reply.send({ data: await transferDetectionService.listPendingSuggestions(userId) });
  }

  static resolve(action: 'accept' | 'dismiss') {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      const { sub: userId } = request.user as { sub: string };
      const { id } = suggestionParamsSchema.parse(request.params);
      if (!(await isSelfScope(userId, request.query))) return reply.status(404).send(NOT_FOUND);

      const result = await transferDetectionService.resolveSuggestion(userId, id, action);
      if ('notFound' in result) return reply.status(404).send(NOT_FOUND);
      if ('conflict' in result) return reply.status(409).send(CONFLICT);
      return reply.send({ ok: true });
    };
  }
}
