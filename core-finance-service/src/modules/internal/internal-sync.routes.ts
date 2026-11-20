import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { insightsContextService } from '../analytics/insights/insights-context.service';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';

// Unico chamador real hoje (grep de `signInternalToken('core-finance-service')` em
// */src/lib/core-finance-service.client.ts): ai-service, para montar contexto de insights.
const ANALYTICS_CONTEXT_READERS = ['ai-service'];

const analyticsContextQuerySchema = z.object({
  userId: z.string().uuid(),
});

export async function internalSyncRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // ─── Analytics Context (used by ai-service to generate insights) ────────────
  // Sinais deterministicos do mes (todo numero calculado aqui); sem transacoes cruas.
  typedApp.get('/analytics-context', {
    schema: {
      querystring: analyticsContextQuerySchema,
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(ANALYTICS_CONTEXT_READERS)],
  }, async (request, reply) => {
    const { userId } = request.query;
    return reply.send(await insightsContextService.build(userId));
  });
}
