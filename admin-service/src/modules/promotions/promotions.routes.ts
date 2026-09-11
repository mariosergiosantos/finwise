import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { promotionsController } from './promotions.controller';
import {
  createPromotionSchema,
  updatePromotionSchema,
  updatePromotionStatusSchema,
  createCouponSchema,
  promotionIdParamSchema,
  couponIdParamSchema,
  couponCodeParamSchema,
  listPromotionsQuerySchema,
} from './promotions.schema';
import { verifyAdminJWT, requireSuperAdmin } from '../../middlewares/verify-admin-jwt';
import { z } from 'zod';

export async function promotionsRoutes(app: FastifyInstance): Promise<void> {
  const server = app.withTypeProvider<ZodTypeProvider>();

  // ─── Promoções ────────────────────────────────────────────────────────────────

  server.get('/promotions', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Promoções'],
      summary: 'Listar promoções',
      security: [{ bearerAuth: [] }],
      querystring: listPromotionsQuerySchema,
    },
  }, promotionsController.listPromotions.bind(promotionsController));

  server.get('/promotions/:id', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Promoções'],
      summary: 'Buscar promoção por ID',
      security: [{ bearerAuth: [] }],
      params: promotionIdParamSchema,
    },
  }, promotionsController.getPromotion.bind(promotionsController));

  server.post('/promotions', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Promoções'],
      summary: 'Criar promoção',
      security: [{ bearerAuth: [] }],
      body: createPromotionSchema,
    },
  }, promotionsController.createPromotion.bind(promotionsController));

  server.put('/promotions/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Promoções'],
      summary: 'Editar promoção (apenas DRAFT ou ACTIVE)',
      security: [{ bearerAuth: [] }],
      params: promotionIdParamSchema,
      body: updatePromotionSchema,
    },
  }, promotionsController.updatePromotion.bind(promotionsController));

  server.patch('/promotions/:id/status', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Promoções'],
      summary: 'Alterar status da promoção',
      description: 'Transições válidas: DRAFT→ACTIVE, ACTIVE→PAUSED, ACTIVE→EXPIRED, PAUSED→ACTIVE, PAUSED→EXPIRED',
      security: [{ bearerAuth: [] }],
      params: promotionIdParamSchema,
      body: updatePromotionStatusSchema,
    },
  }, promotionsController.updatePromotionStatus.bind(promotionsController));

  server.delete('/promotions/:id', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Promoções'],
      summary: 'Soft-delete de promoção (muda status para EXPIRED)',
      security: [{ bearerAuth: [] }],
      params: promotionIdParamSchema,
      response: { 204: z.null() },
    },
  }, promotionsController.deletePromotion.bind(promotionsController));

  // ─── Cupons ────────────────────────────────────────────────────────────────────

  server.get('/coupons', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Cupons'],
      summary: 'Listar cupons',
      security: [{ bearerAuth: [] }],
      querystring: z.object({ promotionId: z.string().uuid().optional() }),
    },
  }, promotionsController.listCoupons.bind(promotionsController));

  server.post('/coupons', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Cupons'],
      summary: 'Criar cupom vinculado a uma promoção',
      security: [{ bearerAuth: [] }],
      body: createCouponSchema,
    },
  }, promotionsController.createCoupon.bind(promotionsController));

  server.patch('/coupons/:id/revoke', {
    preHandler: [verifyAdminJWT, requireSuperAdmin],
    schema: {
      tags: ['Cupons'],
      summary: 'Revogar cupom',
      security: [{ bearerAuth: [] }],
      params: couponIdParamSchema,
    },
  }, promotionsController.revokeCoupon.bind(promotionsController));

  server.get('/coupons/:code/usage', {
    preHandler: [verifyAdminJWT],
    schema: {
      tags: ['Cupons'],
      summary: 'Histórico de uso de um cupom',
      security: [{ bearerAuth: [] }],
      params: couponCodeParamSchema,
    },
  }, promotionsController.getCouponUsage.bind(promotionsController));
}
