jest.mock('../../lib/billing-client', () => ({
  billingClient: {
    getUserSubscription: jest.fn(),
    overrideSubscription: jest.fn(),
    applyCouponToUser: jest.fn(),
  },
}));

jest.mock('../../lib/audit', () => ({ logAdminAction: jest.fn() }));

jest.mock('../../lib/admin-prisma', () => ({
  adminPrisma: { adminAuditLog: { findMany: jest.fn(), count: jest.fn() } },
}));

jest.mock('../../lib/auth-service.client', () => ({
  resolveUserIdFromEmail: jest.fn(),
}));

import { billingClient } from '../../lib/billing-client';
import { logAdminAction } from '../../lib/audit';
import { adminPrisma } from '../../lib/admin-prisma';
import { resolveUserIdFromEmail } from '../../lib/auth-service.client';
import { AdminUsersService } from './admin-users.service';

const service = new AdminUsersService();
const admin = { id: 'admin-1', role: 'SUPERADMIN' };

beforeEach(() => jest.resetAllMocks());

describe('AdminUsersService', () => {
  it('getUserSubscription delega ao billingClient', async () => {
    (billingClient.getUserSubscription as jest.Mock).mockResolvedValue({ id: 's1' });
    expect(await service.getUserSubscription('user-1', admin)).toEqual({ id: 's1' });
    expect(billingClient.getUserSubscription).toHaveBeenCalledWith('user-1', admin);
  });

  it('getUserSubscription resolve e-mail para userId antes de consultar', async () => {
    (resolveUserIdFromEmail as jest.Mock).mockResolvedValue('user-resolved-1');
    (billingClient.getUserSubscription as jest.Mock).mockResolvedValue({ id: 's1' });
    expect(await service.getUserSubscription('user@example.com', admin)).toEqual({ id: 's1' });
    expect(resolveUserIdFromEmail).toHaveBeenCalledWith('user@example.com');
    expect(billingClient.getUserSubscription).toHaveBeenCalledWith('user-resolved-1', admin);
  });

  it('getUserSubscription lança 404 quando e-mail não resolve para nenhum usuário', async () => {
    (resolveUserIdFromEmail as jest.Mock).mockResolvedValue(null);
    await expect(service.getUserSubscription('missing@example.com', admin)).rejects.toMatchObject({ statusCode: 404 });
    expect(billingClient.getUserSubscription).not.toHaveBeenCalled();
  });

  it('overrideSubscription delega e registra auditoria', async () => {
    (billingClient.overrideSubscription as jest.Mock).mockResolvedValue({ id: 's1' });
    const data = { planId: 'p1', reason: 'cortesia', expiresAt: '2026-12-31' } as any;
    await service.overrideSubscription('user-1', data, admin, '1.2.3.4');
    expect(billingClient.overrideSubscription).toHaveBeenCalledWith('user-1', data, admin);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({
      adminId: 'admin-1',
      action: 'subscription.overridden',
      targetId: 'user-1',
      ipAddress: '1.2.3.4',
    }));
  });

  it('applyCouponToUser delega e registra auditoria', async () => {
    (billingClient.applyCouponToUser as jest.Mock).mockResolvedValue({ ok: true });
    await service.applyCouponToUser('user-1', { couponCode: 'X10' } as any, admin);
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'coupon.applied_by_admin' }));
  });

  describe('getAuditLog', () => {
    it('monta where com todos os filtros e pagina', async () => {
      (adminPrisma.adminAuditLog.findMany as jest.Mock).mockResolvedValue([{ id: 'l1' }]);
      (adminPrisma.adminAuditLog.count as jest.Mock).mockResolvedValue(1);

      const result = await service.getAuditLog({
        adminId: 'admin-1', targetType: 'Promotion', action: 'created',
        from: '2026-01-01', to: '2026-02-01', page: 2, limit: 10,
      } as any);

      const where = (adminPrisma.adminAuditLog.findMany as jest.Mock).mock.calls[0][0].where;
      expect(where).toMatchObject({
        adminId: 'admin-1',
        targetType: 'Promotion',
        action: { contains: 'created' },
      });
      expect(where.createdAt.gte).toEqual(new Date('2026-01-01'));
      expect(where.createdAt.lte).toEqual(new Date('2026-02-01'));
      expect((adminPrisma.adminAuditLog.findMany as jest.Mock).mock.calls[0][0].skip).toBe(10);
      expect(result).toEqual({ logs: [{ id: 'l1' }], total: 1, page: 2, limit: 10 });
    });

    it('monta where vazio quando sem filtros', async () => {
      (adminPrisma.adminAuditLog.findMany as jest.Mock).mockResolvedValue([]);
      (adminPrisma.adminAuditLog.count as jest.Mock).mockResolvedValue(0);

      await service.getAuditLog({ page: 1, limit: 20 } as any);

      const where = (adminPrisma.adminAuditLog.findMany as jest.Mock).mock.calls[0][0].where;
      expect(where).toEqual({});
    });

    it('aplica apenas gte quando só from informado', async () => {
      (adminPrisma.adminAuditLog.findMany as jest.Mock).mockResolvedValue([]);
      (adminPrisma.adminAuditLog.count as jest.Mock).mockResolvedValue(0);
      await service.getAuditLog({ from: '2026-01-01', page: 1, limit: 20 } as any);
      const where = (adminPrisma.adminAuditLog.findMany as jest.Mock).mock.calls[0][0].where;
      expect(where.createdAt).toEqual({ gte: new Date('2026-01-01') });
    });
  });
});
