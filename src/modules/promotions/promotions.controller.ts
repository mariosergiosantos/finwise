import { FastifyRequest, FastifyReply } from 'fastify';
import { promotionsService } from './promotions.service';
import {
  CreatePromotionInput,
  UpdatePromotionInput,
  UpdatePromotionStatusInput,
  CreateCouponInput,
  ListPromotionsQuery,
} from './promotions.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

type PromotionIdParam = { id: string };
type CouponIdParam = { id: string };
type CouponCodeParam = { code: string };

export class PromotionsController {
  async listPromotions(
    request: FastifyRequest<{ Querystring: ListPromotionsQuery }>,
    reply: FastifyReply,
  ): Promise<void> {
    const result = await promotionsService.listPromotions(request.query);
    reply.send(result);
  }

  async getPromotion(
    request: FastifyRequest<{ Params: PromotionIdParam }>,
    reply: FastifyReply,
  ): Promise<void> {
    const promotion = await promotionsService.getPromotion(request.params.id);
    reply.send(promotion);
  }

  async createPromotion(
    request: FastifyRequest<{ Body: CreatePromotionInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const promotion = await promotionsService.createPromotion(request.body, sub, request.ip);
    reply.status(201).send(promotion);
  }

  async updatePromotion(
    request: FastifyRequest<{ Params: PromotionIdParam; Body: UpdatePromotionInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const promotion = await promotionsService.updatePromotion(request.params.id, request.body, sub, request.ip);
    reply.send(promotion);
  }

  async updatePromotionStatus(
    request: FastifyRequest<{ Params: PromotionIdParam; Body: UpdatePromotionStatusInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const promotion = await promotionsService.updatePromotionStatus(request.params.id, request.body, sub, request.ip);
    reply.send(promotion);
  }

  async deletePromotion(
    request: FastifyRequest<{ Params: PromotionIdParam }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    await promotionsService.softDeletePromotion(request.params.id, sub, request.ip);
    reply.status(204).send();
  }

  async listCoupons(
    request: FastifyRequest<{ Querystring: { promotionId?: string } }>,
    reply: FastifyReply,
  ): Promise<void> {
    const coupons = await promotionsService.listCoupons(request.query.promotionId);
    reply.send(coupons);
  }

  async createCoupon(
    request: FastifyRequest<{ Body: CreateCouponInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const coupon = await promotionsService.createCoupon(request.body, sub, request.ip);
    reply.status(201).send(coupon);
  }

  async revokeCoupon(
    request: FastifyRequest<{ Params: CouponIdParam }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const coupon = await promotionsService.revokeCoupon(request.params.id, sub, request.ip);
    reply.send(coupon);
  }

  async getCouponUsage(
    request: FastifyRequest<{ Params: CouponCodeParam }>,
    reply: FastifyReply,
  ): Promise<void> {
    const usage = await promotionsService.getCouponUsage(request.params.code);
    reply.send(usage);
  }
}

export const promotionsController = new PromotionsController();
