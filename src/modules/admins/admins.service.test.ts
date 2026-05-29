jest.mock('../../lib/admin-prisma', () => ({
  adminPrisma: {
    adminUser: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  },
}));

jest.mock('../../lib/audit', () => ({
  logAdminAction: jest.fn(),
}));

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
  compare: jest.fn(),
}));

import { adminPrisma } from '../../lib/admin-prisma';
import { AdminsService } from './admins.service';

const service = new AdminsService();
const prisma = adminPrisma as jest.Mocked<typeof adminPrisma>;

beforeEach(() => jest.clearAllMocks());

describe('AdminsService.listAdmins', () => {
  it('retorna lista de admins', async () => {
    const admins = [{ id: '1', email: 'a@a.com', role: 'SUPPORT', isActive: true, lastLoginAt: null, createdAt: new Date() }];
    (prisma.adminUser.findMany as jest.Mock).mockResolvedValue(admins);
    const result = await service.listAdmins();
    expect(result).toEqual(admins);
  });
});

describe('AdminsService.getAdmin', () => {
  it('retorna admin existente', async () => {
    const admin = { id: 'uuid-1', email: 'a@a.com', role: 'SUPERADMIN', isActive: true, lastLoginAt: null, createdAt: new Date() };
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(admin);
    const result = await service.getAdmin('uuid-1');
    expect(result).toEqual(admin);
  });

  it('lança 404 se não encontrado', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(null);
    await expect(service.getAdmin('uuid-x')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('AdminsService.createAdmin', () => {
  it('cria admin com email novo', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(null);
    const created = { id: 'new-id', email: 'b@b.com', role: 'SUPPORT', isActive: true, lastLoginAt: null, createdAt: new Date() };
    (prisma.adminUser.create as jest.Mock).mockResolvedValue(created);

    const result = await service.createAdmin({ email: 'b@b.com', password: 'senha123', role: 'SUPPORT' }, 'actor-id');
    expect(result).toEqual(created);
  });

  it('lança 409 se email já existe', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue({ id: 'existing' });
    await expect(
      service.createAdmin({ email: 'dup@dup.com', password: 'senha123', role: 'SUPPORT' }, 'actor-id'),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('AdminsService.updateAdmin', () => {
  const adminBase = { id: 'uuid-1', email: 'a@a.com', role: 'SUPERADMIN', isActive: true, lastLoginAt: null, createdAt: new Date() };

  it('atualiza role', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...adminBase, role: 'SUPPORT' });
    const result = await service.updateAdmin('uuid-1', { role: 'SUPPORT' }, 'other-actor');
    expect(result.role).toBe('SUPPORT');
  });

  it('impede que SUPERADMIN desative a si mesmo', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    await expect(
      service.updateAdmin('uuid-1', { isActive: false }, 'uuid-1'),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('impede que SUPERADMIN rebaixe a si mesmo para SUPPORT', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    await expect(
      service.updateAdmin('uuid-1', { role: 'SUPPORT' }, 'uuid-1'),
    ).rejects.toMatchObject({ statusCode: 422 });
  });
});

describe('AdminsService.resetPassword', () => {
  it('redefine senha com sucesso', async () => {
    const admin = { id: 'uuid-1', email: 'a@a.com', role: 'SUPERADMIN', isActive: true, lastLoginAt: null, createdAt: new Date() };
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(admin);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue(admin);

    await expect(
      service.resetPassword('uuid-1', { newPassword: 'novaSenha123' }, 'actor-id'),
    ).resolves.toBeUndefined();
  });

  it('lança 404 para admin inexistente', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(null);
    await expect(
      service.resetPassword('uuid-x', { newPassword: 'novaSenha123' }, 'actor-id'),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
