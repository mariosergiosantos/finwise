import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { adminUsersController } from './admin-users.controller';
import {
  overrideSubscriptionSchema,
  applyCouponSchema,
  userIdParamSchema,
  userLookupParamSchema,
  auditLogQuerySchema,
} from './admin-users.schema';
import { verifyAdminJWT, requireSuperAdmin } from '../../middlewares/verify-admin-jwt';

export async function adminUsersRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.get('/users/:userId/subscription', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Usuários'],
      summary: 'Consultar assinatura de um usuário (UUID ou e-mail)',
      security: [{ bearerAuth: [] }],
      params: userLookupParamSchema,
    },
  }, adminUsersController.getUserSubscription.bind(adminUsersController));

  server.post('/users/:userId/subscription/override', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Usuários'],
      summary: 'Forçar plano de um usuário (requer SUPERADMIN)',
      security: [{ bearerAuth: [] }],
      params: userIdParamSchema,
      body: overrideSubscriptionSchema,
    },
  }, adminUsersController.overrideSubscription.bind(adminUsersController));

  server.post('/users/:userId/subscription/coupon', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Usuários'],
      summary: 'Aplicar cupom a um usuário administrativamente (requer SUPERADMIN)',
      security: [{ bearerAuth: [] }],
      params: userIdParamSchema,
      body: applyCouponSchema,
    },
  }, adminUsersController.applyCoupon.bind(adminUsersController));

  server.get('/audit-log', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Auditoria'],
      summary: 'Log de ações administrativas',
      security: [{ bearerAuth: [] }],
      querystring: auditLogQuerySchema,
    },
  }, adminUsersController.getAuditLog.bind(adminUsersController));
}
