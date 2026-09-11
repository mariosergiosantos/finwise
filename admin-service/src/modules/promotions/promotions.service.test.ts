jest.mock('../../lib/billing-client', () => ({
  billingClient: {
    listPromotions: jest.fn(),
    getPromotion: jest.fn(),
    createPromotion: jest.fn(),
    updatePromotion: jest.fn(),
    updatePromotionStatus: jest.fn(),
    deletePromotion: jest.fn(),
    listCoupons: jest.fn(),
    createCoupon: jest.fn(),
    revokeCoupon: jest.fn(),
    getCouponUsage: jest.fn(),
  },
}));

jest.mock('../../lib/audit', () => ({ logAdminAction: jest.fn() }));

import { billingClient } from '../../lib/billing-client';
import { logAdminAction } from '../../lib/audit';
import { PromotionsService } from './promotions.service';

const service = new PromotionsService();
const admin = { id: 'admin-1', role: 'SUPERADMIN' };

beforeEach(() => jest.resetAllMocks());

describe('PromotionsService - promoções', () => {
  it('listPromotions delega', async () => {
    (billingClient.listPromotions as jest.Mock).mockResolvedValue({ promotions: [] });
    await service.listPromotions({ page: 1 } as any, admin);
    expect(billingClient.listPromotions).toHaveBeenCalledWith({ page: 1 }, admin);
  });

  it('getPromotion delega', async () => {
    (billingClient.getPromotion as jest.Mock).mockResolvedValue({ id: 'p1' });
    expect(await service.getPromotion('p1', admin)).toEqual({ id: 'p1' });
  });

  it('createPromotion cria e audita', async () => {
    (billingClient.createPromotion as jest.Mock).mockResolvedValue({ id: 'p1', name: 'Black', discountType: 'PERCENT' });
    await service.createPromotion({ name: 'Black' } as any, admin, '1.1.1.1');
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({
      action: 'promotion.created', targetId: 'p1', payload: { name: 'Black', discountType: 'PERCENT' },
    }));
  });

  it('updatePromotion atualiza e audita', async () => {
    (billingClient.updatePromotion as jest.Mock).mockResolvedValue({ id: 'p1' });
    await service.updatePromotion('p1', { name: 'X' } as any, admin);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'promotion.updated' }));
  });

  it('updatePromotionStatus audita com status em minúsculo', async () => {
    (billingClient.updatePromotionStatus as jest.Mock).mockResolvedValue({ id: 'p1' });
    await service.updatePromotionStatus('p1', { status: 'PAUSED' } as any, admin);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({
      action: 'promotion.status_changed.paused', payload: { to: 'PAUSED' },
    }));
  });

  it('softDeletePromotion remove e audita', async () => {
    (billingClient.deletePromotion as jest.Mock).mockResolvedValue({ id: 'p1' });
    await service.softDeletePromotion('p1', admin);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'promotion.deleted' }));
  });
});

describe('PromotionsService - cupons', () => {
  it('listCoupons delega com promotionId', async () => {
    (billingClient.listCoupons as jest.Mock).mockResolvedValue([]);
    await service.listCoupons('p1', admin);
    expect(billingClient.listCoupons).toHaveBeenCalledWith({ promotionId: 'p1' }, admin);
  });

  it('createCoupon cria e audita', async () => {
    (billingClient.createCoupon as jest.Mock).mockResolvedValue({ id: 'c1', code: 'X10' });
    await service.createCoupon({ promotionId: 'p1', code: 'X10' } as any, admin);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({
      action: 'coupon.created', targetId: 'c1', payload: { code: 'X10', promotionId: 'p1' },
    }));
  });

  it('revokeCoupon revoga e audita', async () => {
    (billingClient.revokeCoupon as jest.Mock).mockResolvedValue({ id: 'c1', code: 'X10' });
    await service.revokeCoupon('c1', admin);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'coupon.revoked' }));
  });

  it('getCouponUsage delega', async () => {
    (billingClient.getCouponUsage as jest.Mock).mockResolvedValue({ id: 'c1' });
    expect(await service.getCouponUsage('X10', admin)).toEqual({ id: 'c1' });
  });
});
