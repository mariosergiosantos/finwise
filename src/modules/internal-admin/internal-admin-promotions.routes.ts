import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { internalAdminPromotionsService } from './internal-admin-promotions.service';
import {
  couponCodeParamsSchema,
  couponIdParamsSchema,
  couponQuerySchema,
  couponResponseSchema,
  couponUsageResponseSchema,
  couponsListResponseSchema,
  createCouponBodySchema,
  createPromotionBodySchema,
  promotionIdParamsSchema,
  promotionResponseSchema,
  promotionsListResponseSchema,
  updatePromotionBodySchema,
  updatePromotionStatusBodySchema,
} from './internal-admin-promotions.schema';

export async function internalAdminPromotionsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/promotions', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Listar promoções',
      response: { 200: promotionsListResponseSchema },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (_request, reply) => {
    const promotions = await internalAdminPromotionsService.listPromotions();
    return reply.send(promotions);
  });

  typedApp.get('/promotions/:id', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Obter promoção por ID',
      params: promotionIdParamsSchema,
      response: {
        200: promotionResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const promotion = await internalAdminPromotionsService.getPromotionById(request.params.id);
    return reply.send(promotion);
  });

  typedApp.post('/promotions', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Criar promoção',
      body: createPromotionBodySchema,
      response: {
        201: promotionResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const adminId = request.headers['x-acting-admin-id'];
    const createdByAdminId = (Array.isArray(adminId) ? adminId[0] : adminId) ?? '00000000-0000-0000-0000-000000000000';

    const promotion = await internalAdminPromotionsService.createPromotion({
      ...request.body,
      createdByAdminId,
    });

    return reply.status(201).send(promotion);
  });

  typedApp.put('/promotions/:id', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Atualizar promoção',
      params: promotionIdParamsSchema,
      body: updatePromotionBodySchema,
      response: {
        200: promotionResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const promotion = await internalAdminPromotionsService.updatePromotion(
      request.params.id,
      request.body,
    );
    return reply.send(promotion);
  });

  typedApp.patch('/promotions/:id/status', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Atualizar status da promoção (state machine)',
      params: promotionIdParamsSchema,
      body: updatePromotionStatusBodySchema,
      response: {
        200: promotionResponseSchema,
        404: z.object({ message: z.string() }),
        422: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const promotion = await internalAdminPromotionsService.updatePromotionStatus(
      request.params.id,
      request.body.status,
    );
    return reply.send(promotion);
  });

  typedApp.delete('/promotions/:id', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Expirar promoção (soft delete)',
      params: promotionIdParamsSchema,
      response: {
        200: promotionResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const promotion = await internalAdminPromotionsService.softDeletePromotion(request.params.id);
    return reply.send(promotion);
  });

  typedApp.get('/coupons', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Listar cupons',
      querystring: couponQuerySchema,
      response: { 200: couponsListResponseSchema },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const coupons = await internalAdminPromotionsService.listCoupons(request.query.promotionId);
    return reply.send(coupons);
  });

  typedApp.post('/coupons', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Criar cupom',
      body: createCouponBodySchema,
      response: {
        201: couponResponseSchema,
        404: z.object({ message: z.string() }),
        409: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const coupon = await internalAdminPromotionsService.createCoupon(request.body);
    return reply.status(201).send(coupon);
  });

  typedApp.patch('/coupons/:id/revoke', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Revogar cupom',
      params: couponIdParamsSchema,
      response: {
        200: couponResponseSchema,
        404: z.object({ message: z.string() }),
        422: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const coupon = await internalAdminPromotionsService.revokeCoupon(request.params.id);
    return reply.send(coupon);
  });

  typedApp.get('/coupons/:code/usage', {
    schema: {
      tags: ['InternalAdmin'],
      summary: 'Obter uso de cupom por código',
      params: couponCodeParamsSchema,
      response: {
        200: couponUsageResponseSchema,
        404: z.object({ message: z.string() }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(['admin-service'])],
  }, async (request, reply) => {
    const usage = await internalAdminPromotionsService.getCouponUsage(request.params.code);
    return reply.send(usage);
  });
}
