import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { internalAdminUsersService } from './internal-admin-users.service';
import {
  applyCouponByAdminBodySchema,
  couponAppliedResponseSchema,
  overrideSubscriptionBodySchema,
  subscriptionResponseSchema,
  userIdParamsSchema,
} from './internal-admin-users.schema';

export async function internalAdminUsersRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/users/:userId/subscription', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Obter assinatura de um usuário',
      params: userIdParamsSchema,
      response: {
        200: subscriptionResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const subscription = await internalAdminUsersService.getUserSubscription(request.params.userId);
    return reply.send(subscription);
  });

  typedApp.post('/users/:userId/subscription/override', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Forçar troca de plano de um usuário',
      params: userIdParamsSchema,
      body: overrideSubscriptionBodySchema,
      response: {
        200: subscriptionResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const subscription = await internalAdminUsersService.overrideSubscription(
      request.params.userId,
      request.body,
    );
    return reply.send(subscription);
  });

  typedApp.post('/users/:userId/subscription/coupon', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Aplicar cupom na assinatura de um usuário (por admin)',
      params: userIdParamsSchema,
      body: applyCouponByAdminBodySchema,
      response: {
        201: couponAppliedResponseSchema,
        404: z.object({ message: z.string() }),
        422: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const result = await internalAdminUsersService.applyCouponByAdmin(
      request.params.userId,
      request.body.couponCode,
    );
    return reply.status(201).send(result);
  });
}
