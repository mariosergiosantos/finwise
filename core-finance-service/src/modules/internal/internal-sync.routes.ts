import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AnalyticsService } from '../analytics/analytics.service';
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
  typedApp.get('/analytics-context', {
    schema: {
      querystring: analyticsContextQuerySchema,
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(ANALYTICS_CONTEXT_READERS)],
  }, async (request, reply) => {
    const { userId } = request.query;
    const service = new AnalyticsService();
    const context = await service.buildInsightsContext(userId);
    return reply.send(context);
  });
}
