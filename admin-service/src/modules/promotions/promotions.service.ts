import { billingClient } from '../../lib/billing-client';
import { logAdminAction } from '../../lib/audit';
import {
  CreatePromotionInput,
  UpdatePromotionInput,
  UpdatePromotionStatusInput,
  CreateCouponInput,
  ListPromotionsQuery,
} from './promotions.schema';

export class PromotionsService {
  // ─── Promoções ────────────────────────────────────────────────────────────────

  async listPromotions(query: ListPromotionsQuery, admin: { id: string; role: string }) {
    return billingClient.listPromotions(query, admin);
  }

  async getPromotion(id: string, admin: { id: string; role: string }) {
    return billingClient.getPromotion(id, admin);
  }

  async createPromotion(data: CreatePromotionInput, admin: { id: string; role: string }, ipAddress?: string) {
    const promotion = await billingClient.createPromotion(data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'promotion.created',
      targetType: 'Promotion',
      targetId: promotion.id,
      payload: { name: promotion.name, discountType: promotion.discountType },
      ipAddress,
    });

    return promotion;
  }

  async updatePromotion(id: string, data: UpdatePromotionInput, admin: { id: string; role: string }, ipAddress?: string) {
    const promotion = await billingClient.updatePromotion(id, data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'promotion.updated',
      targetType: 'Promotion',
      targetId: id,
      payload: data as Record<string, unknown>,
      ipAddress,
    });

    return promotion;
  }

  async updatePromotionStatus(
    id: string,
    data: UpdatePromotionStatusInput,
    admin: { id: string; role: string },
    ipAddress?: string,
  ) {
    const promotion = await billingClient.updatePromotionStatus(id, data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: `promotion.status_changed.${data.status.toLowerCase()}`,
      targetType: 'Promotion',
      targetId: id,
      payload: { to: data.status },
      ipAddress,
    });

    return promotion;
  }

  async softDeletePromotion(id: string, admin: { id: string; role: string }, ipAddress?: string) {
    const promotion = await billingClient.deletePromotion(id, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'promotion.deleted',
      targetType: 'Promotion',
      targetId: id,
      ipAddress,
    });

    return promotion;
  }

  // ─── Cupons ────────────────────────────────────────────────────────────────────

  async listCoupons(promotionId: string | undefined, admin: { id: string; role: string }) {
    return billingClient.listCoupons({ promotionId }, admin);
  }

  async createCoupon(data: CreateCouponInput, admin: { id: string; role: string }, ipAddress?: string) {
    const coupon = await billingClient.createCoupon(data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'coupon.created',
      targetType: 'Coupon',
      targetId: coupon.id,
      payload: { code: coupon.code, promotionId: data.promotionId },
      ipAddress,
    });

    return coupon;
  }

  async revokeCoupon(id: string, admin: { id: string; role: string }, ipAddress?: string) {
    const coupon = await billingClient.revokeCoupon(id, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'coupon.revoked',
      targetType: 'Coupon',
      targetId: id,
      payload: { code: coupon.code },
      ipAddress,
    });

    return coupon;
  }

  async getCouponUsage(code: string, admin: { id: string; role: string }) {
    return billingClient.getCouponUsage(code, admin);
  }
}

export const promotionsService = new PromotionsService();
