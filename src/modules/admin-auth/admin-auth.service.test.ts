import { AdminAuthService } from './admin-auth.service';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';
import bcrypt from 'bcrypt';

jest.mock('../../lib/admin-prisma', () => ({
  adminPrisma: {
    adminUser: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    adminAuditLog: {
      create: jest.fn(),
    },
  },
}));

jest.mock('../../lib/audit', () => ({
  logAdminAction: jest.fn(),
}));

const mockFindUnique = adminPrisma.adminUser.findUnique as jest.Mock;
const mockUpdate = adminPrisma.adminUser.update as jest.Mock;

const fakeAdmin = {
  id: 'admin-uuid-1',
  email: 'admin@finwise.local',
  passwordHash: '',
  role: 'SUPERADMIN',
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const signFn = jest.fn().mockResolvedValue('mocked-jwt-token');

beforeAll(async () => {
  fakeAdmin.passwordHash = await bcrypt.hash('Admin@123456', 12);
});

describe('AdminAuthService', () => {
  const service = new AdminAuthService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('login', () => {
    it('retorna accessToken e dados do admin quando credenciais estão corretas', async () => {
      mockFindUnique.mockResolvedValue(fakeAdmin);
      mockUpdate.mockResolvedValue(fakeAdmin);

      const result = await service.login('admin@finwise.local', 'Admin@123456', signFn);

      expect(result.accessToken).toBe('mocked-jwt-token');
      expect(result.admin.email).toBe('admin@finwise.local');
      expect(result.admin.role).toBe('SUPERADMIN');
      expect(signFn).toHaveBeenCalledWith({
        sub: fakeAdmin.id,
        role: 'SUPERADMIN',
        email: fakeAdmin.email,
      });
    });

    it('lança 401 quando admin não existe', async () => {
      mockFindUnique.mockResolvedValue(null);

      await expect(
        service.login('naoexiste@finwise.local', 'qualquer', signFn),
      ).rejects.toMatchObject({ statusCode: 401, message: 'Credenciais inválidas' });
    });

    it('lança 401 quando admin está inativo', async () => {
      mockFindUnique.mockResolvedValue({ ...fakeAdmin, isActive: false });

      await expect(
        service.login('admin@finwise.local', 'Admin@123456', signFn),
      ).rejects.toMatchObject({ statusCode: 401 });
    });

    it('lança 401 quando senha está errada', async () => {
      mockFindUnique.mockResolvedValue(fakeAdmin);

      await expect(
        service.login('admin@finwise.local', 'senhaErrada', signFn),
      ).rejects.toMatchObject({ statusCode: 401 });
    });

    it('registra audit log após login bem-sucedido', async () => {
      mockFindUnique.mockResolvedValue(fakeAdmin);
      mockUpdate.mockResolvedValue(fakeAdmin);

      await service.login('admin@finwise.local', 'Admin@123456', signFn, '127.0.0.1');

      expect(logAdminAction).toHaveBeenCalledWith(
        expect.objectContaining({
          adminId: fakeAdmin.id,
          action: 'auth.login',
          ipAddress: '127.0.0.1',
        }),
      );
    });

    it('atualiza lastLoginAt após login bem-sucedido', async () => {
      mockFindUnique.mockResolvedValue(fakeAdmin);
      mockUpdate.mockResolvedValue(fakeAdmin);

      await service.login('admin@finwise.local', 'Admin@123456', signFn);

      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: fakeAdmin.id },
          data: expect.objectContaining({ lastLoginAt: expect.any(Date) }),
        }),
      );
    });
  });

  describe('getMe', () => {
    it('retorna dados do admin quando ID existe', async () => {
      mockFindUnique.mockResolvedValue({
        id: fakeAdmin.id,
        email: fakeAdmin.email,
        role: fakeAdmin.role,
        isActive: fakeAdmin.isActive,
        lastLoginAt: null,
      });

      const result = await service.getMe(fakeAdmin.id);

      expect(result.id).toBe(fakeAdmin.id);
      expect(result.email).toBe(fakeAdmin.email);
    });

    it('lança 404 quando admin não existe', async () => {
      mockFindUnique.mockResolvedValue(null);

      await expect(service.getMe('id-inexistente')).rejects.toMatchObject({ statusCode: 404 });
    });
  });
});
