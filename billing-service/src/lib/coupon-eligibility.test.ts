import { DiscountType, PromotionStatus } from '@prisma/client';
import {
  calculateDiscountAmount,
  evaluateCouponEligibility,
  type CouponWithPromotion,
} from './coupon-eligibility';

function buildCoupon(overrides: Partial<CouponWithPromotion> = {}): CouponWithPromotion {
  return {
    id: 'coupon-1',
    promotionId: 'promotion-1',
    code: 'SAVE20',
    maxUses: null,
    currentUses: 0,
    restrictedToUserId: null,
    isRevoked: false,
    expiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    promotion: {
      id: 'promotion-1',
      name: '20% OFF',
      description: null,
      discountType: DiscountType.PERCENTAGE,
      discountValue: 20 as unknown as CouponWithPromotion['promotion']['discountValue'],
      applicablePlanId: null,
      maxRedemptions: null,
      currentRedemptions: 0,
      startsAt: new Date(Date.now() - 1_000),
      expiresAt: null,
      status: PromotionStatus.ACTIVE,
      isPublic: false,
      createdByAdminId: 'admin-1',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    ...overrides,
  } as CouponWithPromotion;
}

describe('calculateDiscountAmount', () => {
  it('calculates a percentage discount', () => {
    expect(calculateDiscountAmount({ planPrice: 29.9, discountType: DiscountType.PERCENTAGE, discountValue: 20 }))
      .toBe(5.98);
  });

  it('clamps a fixed discount to the plan price', () => {
    expect(calculateDiscountAmount({ planPrice: 10, discountType: DiscountType.FIXED_AMOUNT, discountValue: 50 }))
      .toBe(10);
  });

  it('never returns a negative discount', () => {
    expect(calculateDiscountAmount({ planPrice: 10, discountType: DiscountType.FIXED_AMOUNT, discountValue: -5 }))
      .toBe(0);
  });
});

describe('evaluateCouponEligibility', () => {
  const baseInput = { userId: 'user-1', planId: 'plan-pro', planPrice: 29.9 };

  it('rejects a missing coupon', () => {
    expect(evaluateCouponEligibility(null, false, baseInput)).toEqual({
      success: false,
      reason: 'Cupom inválido ou revogado.',
      statusCode: 404,
    });
  });

  it('rejects a revoked coupon', () => {
    expect(evaluateCouponEligibility(buildCoupon({ isRevoked: true }), false, baseInput)).toEqual({
      success: false,
      reason: 'Cupom inválido ou revogado.',
      statusCode: 404,
    });
  });

  it('rejects when the promotion is not active', () => {
    const coupon = buildCoupon({ promotion: { ...buildCoupon().promotion, status: PromotionStatus.PAUSED } });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: false,
      reason: 'A promoção associada ao cupom não está ativa.',
      statusCode: 422,
    });
  });

  it('rejects when the promotion has not started', () => {
    const coupon = buildCoupon({
      promotion: { ...buildCoupon().promotion, startsAt: new Date(Date.now() + 86_400_000) },
    });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: false,
      reason: 'A promoção ainda não iniciou.',
      statusCode: 422,
    });
  });

  it('accepts a promotion that starts at this exact instant', () => {
    const now = new Date();
    const coupon = buildCoupon({ promotion: { ...buildCoupon().promotion, startsAt: now } });
    expect(evaluateCouponEligibility(coupon, false, { ...baseInput, now })).toEqual({
      success: true,
      discountAmount: 5.98,
    });
  });

  it('rejects when the promotion already expired', () => {
    const coupon = buildCoupon({
      promotion: { ...buildCoupon().promotion, expiresAt: new Date(Date.now() - 1_000) },
    });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: false,
      reason: 'A promoção associada ao cupom expirou.',
      statusCode: 422,
    });
  });

  it('accepts a promotion that expires at this exact instant (not yet expired)', () => {
    const now = new Date();
    const coupon = buildCoupon({ promotion: { ...buildCoupon().promotion, expiresAt: now } });
    expect(evaluateCouponEligibility(coupon, false, { ...baseInput, now })).toEqual({
      success: true,
      discountAmount: 5.98,
    });
  });

  it('accepts a coupon whose promotion has a future expiry date set', () => {
    const coupon = buildCoupon({
      promotion: { ...buildCoupon().promotion, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: true,
      discountAmount: 5.98,
    });
  });

  it('rejects an expired coupon', () => {
    const coupon = buildCoupon({ expiresAt: new Date(Date.now() - 1_000) });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: false,
      reason: 'Cupom expirado.',
      statusCode: 422,
    });
  });

  it('accepts a coupon that expires at this exact instant (not yet expired)', () => {
    const now = new Date();
    const coupon = buildCoupon({ expiresAt: now });
    expect(evaluateCouponEligibility(coupon, false, { ...baseInput, now })).toEqual({
      success: true,
      discountAmount: 5.98,
    });
  });

  it('accepts a coupon with a future expiry date set', () => {
    const coupon = buildCoupon({ expiresAt: new Date(Date.now() + 86_400_000) });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: true,
      discountAmount: 5.98,
    });
  });

  it('rejects a coupon restricted to another user', () => {
    const coupon = buildCoupon({ restrictedToUserId: 'other-user' });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: false,
      reason: 'Este cupom é nominal.',
      statusCode: 403,
    });
  });

  it('accepts a coupon restricted to the requesting user', () => {
    const coupon = buildCoupon({ restrictedToUserId: baseInput.userId });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: true,
      discountAmount: 5.98,
    });
  });

  it('rejects a coupon with no uses left', () => {
    const coupon = buildCoupon({ maxUses: 1, currentUses: 1 });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: false,
      reason: 'Cupom sem usos disponíveis.',
      statusCode: 422,
    });
  });

  it('rejects when the promotion hit its max redemptions', () => {
    const coupon = buildCoupon({
      promotion: { ...buildCoupon().promotion, maxRedemptions: 1, currentRedemptions: 1 },
    });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: false,
      reason: 'A promoção atingiu o limite máximo de resgates.',
      statusCode: 422,
    });
  });

  it('rejects when the coupon does not apply to the given plan', () => {
    const coupon = buildCoupon({
      promotion: { ...buildCoupon().promotion, applicablePlanId: 'plan-family' },
    });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: false,
      reason: 'Cupom não aplicável ao plano atual.',
      statusCode: 422,
    });
  });

  it('rejects a coupon already redeemed by the user', () => {
    expect(evaluateCouponEligibility(buildCoupon(), true, baseInput)).toEqual({
      success: false,
      reason: 'Este cupom já foi utilizado por este usuário.',
      statusCode: 422,
    });
  });

  it('accepts an eligible coupon and computes the discount', () => {
    expect(evaluateCouponEligibility(buildCoupon(), false, baseInput)).toEqual({
      success: true,
      discountAmount: 5.98,
    });
  });

  it('accepts a coupon applicable to the given plan explicitly', () => {
    const coupon = buildCoupon({
      promotion: { ...buildCoupon().promotion, applicablePlanId: 'plan-pro' },
    });
    expect(evaluateCouponEligibility(coupon, false, baseInput)).toEqual({
      success: true,
      discountAmount: 5.98,
    });
  });
});
