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

jest.mock('../../lib/redis', () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  },
}));

jest.mock('../../lib/admin-session-revocation', () => ({
  adminRefreshKey: (jti: string) => `admin:refresh:${jti}`,
  trackAdminRefreshToken: jest.fn(),
  untrackAdminRefreshToken: jest.fn(),
  revokeAllAdminSessions: jest.fn(),
}));

jest.mock('crypto', () => ({
  ...jest.requireActual('crypto'),
  randomUUID: jest.fn().mockReturnValue('test-jti-uuid'),
}));

import { AdminAuthService } from './admin-auth.service';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';
import { redis } from '../../lib/redis';
import bcrypt from 'bcrypt';
import { trackAdminRefreshToken, untrackAdminRefreshToken } from '../../lib/admin-session-revocation';

const redisMock = redis as jest.Mocked<typeof redis>;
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
const verifyFn = jest.fn();

beforeAll(async () => {
  fakeAdmin.passwordHash = await bcrypt.hash('Admin@123456', 12);
});

describe('AdminAuthService', () => {
  const service = new AdminAuthService();

  beforeEach(() => {
    jest.clearAllMocks();
    redisMock.set.mockResolvedValue('OK');
    redisMock.del.mockResolvedValue(1);
  });

  describe('login', () => {
    it('retorna accessToken, refreshToken e dados do admin quando credenciais estão corretas', async () => {
      mockFindUnique.mockResolvedValue(fakeAdmin);
      mockUpdate.mockResolvedValue(fakeAdmin);

      const result = await service.login('admin@finwise.local', 'Admin@123456', signFn);

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result.admin.email).toBe('admin@finwise.local');
      expect(result.admin.role).toBe('SUPERADMIN');
    });

    it('lança 401 quando admin não existe', async () => {
      mockFindUnique.mockResolvedValue(null);
      await expect(service.login('naoexiste@finwise.local', 'qualquer', signFn))
        .rejects.toMatchObject({ statusCode: 401, message: 'Credenciais inválidas' });
    });

    it('lança 401 quando admin está inativo', async () => {
      mockFindUnique.mockResolvedValue({ ...fakeAdmin, isActive: false });
      await expect(service.login('admin@finwise.local', 'Admin@123456', signFn))
        .rejects.toMatchObject({ statusCode: 401 });
    });

    it('lança 401 quando senha está errada', async () => {
      mockFindUnique.mockResolvedValue(fakeAdmin);
      await expect(service.login('admin@finwise.local', 'senhaErrada', signFn))
        .rejects.toMatchObject({ statusCode: 401 });
    });

    it('registra audit log após login bem-sucedido', async () => {
      mockFindUnique.mockResolvedValue(fakeAdmin);
      mockUpdate.mockResolvedValue(fakeAdmin);
      await service.login('admin@finwise.local', 'Admin@123456', signFn, '127.0.0.1');
      expect(logAdminAction).toHaveBeenCalledWith(
        expect.objectContaining({ adminId: fakeAdmin.id, action: 'auth.login', ipAddress: '127.0.0.1' }),
      );
    });

    it('atualiza lastLoginAt após login bem-sucedido', async () => {
      mockFindUnique.mockResolvedValue(fakeAdmin);
      mockUpdate.mockResolvedValue(fakeAdmin);
      await service.login('admin@finwise.local', 'Admin@123456', signFn);
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: fakeAdmin.id }, data: expect.objectContaining({ lastLoginAt: expect.any(Date) }) }),
      );
    });
  });

  describe('refresh', () => {
    it('rotaciona token com sucesso', async () => {
      verifyFn.mockResolvedValue({ sub: fakeAdmin.id, type: 'refresh', jti: 'old-jti' });
      redisMock.get.mockResolvedValue(JSON.stringify({ adminId: fakeAdmin.id }));
      mockFindUnique.mockResolvedValue(fakeAdmin);

      const result = await service.refresh('old-refresh', signFn, verifyFn);
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(redisMock.del).toHaveBeenCalledWith('admin:refresh:old-jti');
      expect(untrackAdminRefreshToken).toHaveBeenCalledWith(fakeAdmin.id, 'old-jti');
      expect(trackAdminRefreshToken).toHaveBeenCalledWith(fakeAdmin.id, 'test-jti-uuid', expect.any(Number));
    });

    it('emite o novo refresh com type refresh e audiencia propria (ADM-01)', async () => {
      verifyFn.mockResolvedValue({ sub: fakeAdmin.id, type: 'refresh', jti: 'old-jti' });
      redisMock.get.mockResolvedValue(JSON.stringify({ adminId: fakeAdmin.id }));
      mockFindUnique.mockResolvedValue(fakeAdmin);

      await service.refresh('old-refresh', signFn, verifyFn);

      // access: sem type nem aud; refresh: type + aud que o verifyAdminJWT recusa
      expect(signFn).toHaveBeenCalledWith({ sub: fakeAdmin.id, role: fakeAdmin.role, email: fakeAdmin.email });
      expect(signFn).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'refresh', aud: 'admin-refresh', jti: 'test-jti-uuid' }),
        expect.objectContaining({ expiresIn: expect.any(String) }),
      );
    });

    it('lança 401 se JWT inválido', async () => {
      verifyFn.mockRejectedValue(new Error('invalid'));
      await expect(service.refresh('bad', signFn, verifyFn)).rejects.toMatchObject({ statusCode: 401 });
    });

    it('lança 401 se tipo não é refresh', async () => {
      verifyFn.mockResolvedValue({ type: 'access', jti: 'jti' });
      await expect(service.refresh('token', signFn, verifyFn)).rejects.toMatchObject({ statusCode: 401 });
    });

    it('lança 401 se jti não está no Redis', async () => {
      verifyFn.mockResolvedValue({ type: 'refresh', jti: 'old-jti' });
      redisMock.get.mockResolvedValue(null);
      await expect(service.refresh('token', signFn, verifyFn)).rejects.toMatchObject({ statusCode: 401 });
    });

    it('lança 401 se admin foi desativado após emissão do token', async () => {
      verifyFn.mockResolvedValue({ type: 'refresh', jti: 'old-jti' });
      redisMock.get.mockResolvedValue(JSON.stringify({ adminId: fakeAdmin.id }));
      mockFindUnique.mockResolvedValue({ ...fakeAdmin, isActive: false });
      await expect(service.refresh('token', signFn, verifyFn)).rejects.toMatchObject({ statusCode: 401 });
    });
  });

  describe('logout', () => {
    it('revoga refresh token no Redis', async () => {
      verifyFn.mockResolvedValue({ type: 'refresh', jti: 'jti-to-revoke' });
      await service.logout('refresh-token', verifyFn);
      expect(redisMock.del).toHaveBeenCalledWith('admin:refresh:jti-to-revoke');
      expect(untrackAdminRefreshToken).not.toHaveBeenCalled();
    });

    it('remove o refresh token do indice do admin', async () => {
      verifyFn.mockResolvedValue({ sub: fakeAdmin.id, type: 'refresh', jti: 'jti-to-revoke' });
      await service.logout('refresh-token', verifyFn);
      expect(untrackAdminRefreshToken).toHaveBeenCalledWith(fakeAdmin.id, 'jti-to-revoke');
    });

    it('não lança erro se token inválido', async () => {
      verifyFn.mockRejectedValue(new Error('invalid'));
      await expect(service.logout('bad-token', verifyFn)).resolves.toBeUndefined();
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
