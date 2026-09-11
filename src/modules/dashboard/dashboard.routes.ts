import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { dashboardController } from './dashboard.controller';
import { dashboardMetricsQuerySchema } from './dashboard.schema';
import { verifyAdminJWT } from '../../middlewares/verify-admin-jwt';

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.get('/metrics', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Dashboard'],
      summary: 'Métricas de negócio agregadas (MRR, churn, assinantes, trials, receita mensal)',
      security: [{ bearerAuth: [] }],
      querystring: dashboardMetricsQuerySchema,
    },
  }, dashboardController.getMetrics.bind(dashboardController));
}
