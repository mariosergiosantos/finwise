import { FastifyInstance } from 'fastify';
import { AnalyticsService } from '../analytics/analytics.service';
import { verifyServiceToken } from '../../middlewares/verify-service-token';

export async function internalSyncRoutes(app: FastifyInstance) {
  // ─── Analytics Context (used by ai-service to generate insights) ────────────
  app.get('/analytics-context', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const { userId } = request.query as { userId?: string };
    if (!userId) {
      return reply.status(400).send({ message: 'userId query param is required' });
    }
    const service = new AnalyticsService();
    const context = await service.buildInsightsContext(userId);
    return reply.send(context);
  });
}
