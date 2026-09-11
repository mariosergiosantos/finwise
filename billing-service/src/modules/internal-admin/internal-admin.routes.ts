import type { FastifyInstance } from 'fastify';
import { internalAdminFeaturesRoutes } from './internal-admin-features.routes';
import { internalAdminMetricsRoutes } from './internal-admin-metrics.routes';
import { internalAdminPlansRoutes } from './internal-admin-plans.routes';
import { internalAdminPromotionsRoutes } from './internal-admin-promotions.routes';
import { internalAdminUsersRoutes } from './internal-admin-users.routes';

export async function internalAdminRoutes(app: FastifyInstance) {
  app.register(internalAdminPlansRoutes, { prefix: '/plans' });
  app.register(internalAdminPromotionsRoutes);
  app.register(internalAdminUsersRoutes);
  app.register(internalAdminFeaturesRoutes);
  app.register(internalAdminMetricsRoutes);
}
