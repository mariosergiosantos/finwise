import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { resolveDataScope } from '../../lib/data-scope';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { financingsBodySchema, investmentsBodySchema } from './ai-tools.schema';
import { wealthAiToolsService } from './ai-tools.service';

// Unico chamador: o orquestrador do chat com os dados, no ai-service.
const AI_TOOLS_CALLERS = ['ai-service'];

/**
 * Ferramentas de consulta (somente leitura) do chat com os dados. O ai-service envia o `userId`
 * do JWT do usuario e o `scope` pedido pelo front; `resolveDataScope` o valida contra o grupo
 * familiar real (403 se o membro nao for do grupo).
 */
export async function aiToolsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.addHook('onRequest', verifyServiceToken(AI_TOOLS_CALLERS));

  typedApp.post('/investments', { schema: { body: investmentsBodySchema } }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await wealthAiToolsService.investments(scope, request.body));
  });

  typedApp.post('/financings', { schema: { body: financingsBodySchema } }, async (request, reply) => {
    const scope = await resolveDataScope(request.body.userId, request.body.scope);
    return reply.send(await wealthAiToolsService.financings(scope, request.body));
  });
}
