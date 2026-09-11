import { DiscountType, type Coupon, type Promotion } from '@prisma/client';

/**
 * Regra de elegibilidade de cupom, extraída de `BillingService.applyCoupon` para ser
 * reutilizada pelo fluxo de checkout real (`payment.service.ts`): ambos precisam validar
 * o mesmo conjunto de condições e calcular o mesmo desconto, sem duplicar a lógica.
 *
 * É uma função pura — recebe os registros já buscados pelo chamador (cada um decide como
 * e em que transação buscar `coupon`/`redemption`) e não faz nenhuma leitura ou escrita
 * própria, para não impor uma forma de acesso a dados a quem a chama.
 */

export type CouponWithPromotion = Coupon & { promotion: Promotion };

export interface CouponEligibilityInput {
  userId: string;
  planId: string;
  planPrice: number;
  now?: Date;
}

export type CouponEligibilityResult =
  | { success: true; discountAmount: number }
  | { success: false; reason: string; statusCode: number };

export function calculateDiscountAmount(params: {
  planPrice: number;
  discountType: DiscountType;
  discountValue: number;
}): number {
  const rawDiscount = params.discountType === DiscountType.PERCENTAGE
    ? params.planPrice * (params.discountValue / 100)
    : params.discountValue;

  return Math.max(0, Math.min(params.planPrice, Math.round(rawDiscount * 100) / 100));
}

export function evaluateCouponEligibility(
  coupon: CouponWithPromotion | null,
  alreadyRedeemedByUser: boolean,
  input: CouponEligibilityInput,
): CouponEligibilityResult {
  if (!coupon || coupon.isRevoked) {
    return { success: false, reason: 'Cupom inválido ou revogado.', statusCode: 404 };
  }

  const now = input.now ?? new Date();

  if (coupon.promotion.status !== 'ACTIVE') {
    return {
      success: false,
      reason: 'A promoção associada ao cupom não está ativa.',
      statusCode: 422,
    };
  }

  if (coupon.promotion.startsAt > now) {
    return { success: false, reason: 'A promoção ainda não iniciou.', statusCode: 422 };
  }

  if (coupon.promotion.expiresAt && coupon.promotion.expiresAt < now) {
    return { success: false, reason: 'A promoção associada ao cupom expirou.', statusCode: 422 };
  }

  if (coupon.expiresAt && coupon.expiresAt < now) {
    return { success: false, reason: 'Cupom expirado.', statusCode: 422 };
  }

  if (coupon.restrictedToUserId && coupon.restrictedToUserId !== input.userId) {
    return { success: false, reason: 'Este cupom é nominal.', statusCode: 403 };
  }

  if (coupon.maxUses !== null && coupon.currentUses >= coupon.maxUses) {
    return { success: false, reason: 'Cupom sem usos disponíveis.', statusCode: 422 };
  }

  if (
    coupon.promotion.maxRedemptions !== null
    && coupon.promotion.currentRedemptions >= coupon.promotion.maxRedemptions
  ) {
    return {
      success: false,
      reason: 'A promoção atingiu o limite máximo de resgates.',
      statusCode: 422,
    };
  }

  if (coupon.promotion.applicablePlanId && coupon.promotion.applicablePlanId !== input.planId) {
    return { success: false, reason: 'Cupom não aplicável ao plano atual.', statusCode: 422 };
  }

  if (alreadyRedeemedByUser) {
    return {
      success: false,
      reason: 'Este cupom já foi utilizado por este usuário.',
      statusCode: 422,
    };
  }

  const discountAmount = calculateDiscountAmount({
    planPrice: input.planPrice,
    discountType: coupon.promotion.discountType,
    discountValue: Number(coupon.promotion.discountValue),
  });

  return { success: true, discountAmount };
}
