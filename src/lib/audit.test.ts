jest.mock('./admin-prisma', () => ({
  adminPrisma: { adminAuditLog: { create: jest.fn() } },
}));

import { adminPrisma } from './admin-prisma';
import { logAdminAction } from './audit';

beforeEach(() => jest.resetAllMocks());

describe('logAdminAction', () => {
  it('persiste com defaults null quando campos opcionais ausentes', async () => {
    (adminPrisma.adminAuditLog.create as jest.Mock).mockResolvedValue({});
    await logAdminAction({ adminId: 'admin-1', action: 'x.done' });
    expect(adminPrisma.adminAuditLog.create).toHaveBeenCalledWith({
      data: {
        adminId: 'admin-1',
        action: 'x.done',
        targetType: null,
        targetId: null,
        payload: undefined,
        ipAddress: null,
      },
    });
  });

  it('persiste payload e demais campos quando informados', async () => {
    (adminPrisma.adminAuditLog.create as jest.Mock).mockResolvedValue({});
    await logAdminAction({
      adminId: 'admin-1', action: 'x', targetType: 'T', targetId: 't1',
      payload: { a: 1 }, ipAddress: '1.1.1.1',
    });
    expect(adminPrisma.adminAuditLog.create).toHaveBeenCalledWith({
      data: { adminId: 'admin-1', action: 'x', targetType: 'T', targetId: 't1', payload: { a: 1 }, ipAddress: '1.1.1.1' },
    });
  });

  it('não propaga erro quando a persistência falha (apenas loga)', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    (adminPrisma.adminAuditLog.create as jest.Mock).mockRejectedValue(new Error('db down'));
    await expect(logAdminAction({ adminId: 'admin-1', action: 'x' })).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
