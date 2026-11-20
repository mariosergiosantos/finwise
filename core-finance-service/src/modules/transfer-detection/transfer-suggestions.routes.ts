import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { TransferSuggestionsController } from './transfer-suggestions.controller';
import { scopeQuerySchema, suggestionParamsSchema } from './transfer-suggestions.schema';

export async function transferSuggestionRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyJWT);

  typedApp.get('/', {
    schema: {
      tags: ['Transactions'],
      summary: 'Listar sugestoes de transferencia',
      description: 'Sugestoes pendentes de pares de transferencia entre contas proprias. So o escopo self devolve dados.',
      security: [{ bearerAuth: [] }],
      querystring: scopeQuerySchema,
    },
  }, TransferSuggestionsController.list);

  for (const action of ['accept', 'dismiss'] as const) {
    typedApp.post(`/:id/${action}`, {
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags: ['Transactions'],
        summary: action === 'accept' ? 'Aceitar sugestao de transferencia' : 'Recusar sugestao de transferencia',
        security: [{ bearerAuth: [] }],
        params: suggestionParamsSchema,
        querystring: scopeQuerySchema,
        body: z.any().optional(),
      },
    }, TransferSuggestionsController.resolve(action));
  }
}
