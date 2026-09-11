import { FastifyRequest, FastifyReply } from 'fastify';
import { dashboardService } from './dashboard.service';
import { DashboardMetricsQuery } from './dashboard.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

export class DashboardController {
  async getMetrics(request: FastifyRequest<{ Querystring: DashboardMetricsQuery }>, reply: FastifyReply): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const metrics = await dashboardService.getMetrics(request.query.months, { id: admin.sub, role: admin.role });
    reply.send(metrics);
  }
}

export const dashboardController = new DashboardController();
