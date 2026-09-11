import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { internalAdminMetricsService } from './internal-admin-metrics.service';
import { metricsQuerySchema, metricsResponseSchema } from './internal-admin-metrics.schema';

export async function internalAdminMetricsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/metrics', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Métricas agregadas de negócio (MRR, churn, assinantes, trials, receita mensal)',
      querystring: metricsQuerySchema,
      response: { 200: metricsResponseSchema },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const metrics = await internalAdminMetricsService.getMetrics(request.query.months);
    return reply.send(metrics);
  });
}
