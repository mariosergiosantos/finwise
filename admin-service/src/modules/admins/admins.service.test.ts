jest.mock('../../lib/admin-prisma', () => {
  const adminPrisma: Record<string, unknown> = {
    adminUser: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    $executeRaw: jest.fn().mockResolvedValue(0),
  };
  // A transacao interativa recebe o proprio mock como cliente da transacao.
  adminPrisma.$transaction = jest.fn(async (fn: (tx: unknown) => unknown) => fn(adminPrisma));
  return { adminPrisma };
});

jest.mock('../../lib/admin-session-revocation', () => ({
  revokeAllAdminSessions: jest.fn().mockResolvedValue(undefined),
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
import { logAdminAction } from '../../lib/audit';
import { revokeAllAdminSessions } from '../../lib/admin-session-revocation';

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
    (prisma.adminUser.count as jest.Mock).mockResolvedValue(2);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...adminBase, role: 'SUPPORT' });
    const result = await service.updateAdmin('uuid-1', { role: 'SUPPORT' }, 'other-actor');
    expect(result.role).toBe('SUPPORT');
  });

  // ADM-02 (auditoria QA 2026-11-21): o middleware confia no role do token; sem
  // revogar, o token antigo valia SUPERADMIN (ou valia de todo) por ate 8h.
  it('encerra as sessoes do admin rebaixado', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    (prisma.adminUser.count as jest.Mock).mockResolvedValue(2);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...adminBase, role: 'SUPPORT' });
    await service.updateAdmin('uuid-1', { role: 'SUPPORT' }, 'other-actor');
    expect(revokeAllAdminSessions).toHaveBeenCalledWith('uuid-1');
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'admin.updated', payload: expect.objectContaining({ sessionsRevoked: true }) }),
    );
  });

  it('encerra as sessoes do admin desativado', async () => {
    const support = { ...adminBase, role: 'SUPPORT' };
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(support);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...support, isActive: false });
    await service.updateAdmin('uuid-1', { isActive: false }, 'other-actor');
    expect(revokeAllAdminSessions).toHaveBeenCalledWith('uuid-1');
  });

  it('encerra as sessoes quando o admin e promovido', async () => {
    const support = { ...adminBase, role: 'SUPPORT' };
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(support);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue(adminBase);
    await service.updateAdmin('uuid-1', { role: 'SUPERADMIN' }, 'other-actor');
    expect(revokeAllAdminSessions).toHaveBeenCalledWith('uuid-1');
  });

  it('nao encerra sessoes quando nada de acesso muda', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue(adminBase);
    await service.updateAdmin('uuid-1', { role: 'SUPERADMIN', isActive: true }, 'other-actor');
    expect(revokeAllAdminSessions).not.toHaveBeenCalled();
  });

  it('salva a mudanca e audita sessionsRevoked false quando o Redis falha', async () => {
    const support = { ...adminBase, role: 'SUPPORT' };
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(support);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...support, isActive: false });
    (revokeAllAdminSessions as jest.Mock).mockRejectedValueOnce(new Error('redis down'));
    await expect(service.updateAdmin('uuid-1', { isActive: false }, 'other-actor')).resolves.toBeDefined();
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ payload: expect.objectContaining({ sessionsRevoked: false }) }),
    );
  });

  it('impede rebaixar o ultimo SUPERADMIN ativo (409)', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    (prisma.adminUser.count as jest.Mock).mockResolvedValue(1);
    await expect(
      service.updateAdmin('uuid-1', { role: 'SUPPORT' }, 'other-actor'),
    ).rejects.toMatchObject({ statusCode: 409, message: 'Não é possível desativar ou rebaixar o último SUPERADMIN ativo' });
    expect(prisma.adminUser.count).toHaveBeenCalledWith({ where: { role: 'SUPERADMIN', isActive: true } });
    expect(prisma.adminUser.update).not.toHaveBeenCalled();
    expect(revokeAllAdminSessions).not.toHaveBeenCalled();
  });

  it('impede desativar o ultimo SUPERADMIN ativo (409)', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    (prisma.adminUser.count as jest.Mock).mockResolvedValue(1);
    await expect(
      service.updateAdmin('uuid-1', { isActive: false }, 'other-actor'),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  // Revisao de seguranca: count + update fora de transacao deixava dois
  // rebaixamentos simultaneos zerarem os SUPERADMINs. O advisory lock fixo,
  // tomado na transacao antes do count, serializa essas mudancas.
  it('conta e atualiza na mesma transacao, depois do advisory lock', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    (prisma.adminUser.count as jest.Mock).mockResolvedValue(2);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...adminBase, role: 'SUPPORT' });

    await service.updateAdmin('uuid-1', { role: 'SUPPORT' }, 'other-actor');

    const lock = (prisma.$executeRaw as jest.Mock);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(lock).toHaveBeenCalledTimes(1);
    expect((lock.mock.calls[0][0] as TemplateStringsArray).join('?')).toContain('pg_advisory_xact_lock');
    const order = (fn: unknown) => (fn as jest.Mock).mock.invocationCallOrder[0];
    expect(order(lock)).toBeLessThan(order(prisma.adminUser.count));
    expect(order(prisma.adminUser.count)).toBeLessThan(order(prisma.adminUser.update));
  });

  it('com o lock, o segundo rebaixamento simultaneo ve 1 SUPERADMIN e recebe 409', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    (prisma.adminUser.count as jest.Mock).mockResolvedValueOnce(2).mockResolvedValueOnce(1);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...adminBase, role: 'SUPPORT' });

    const results = await Promise.allSettled([
      service.updateAdmin('uuid-1', { role: 'SUPPORT' }, 'actor-a'),
      service.updateAdmin('uuid-2', { role: 'SUPPORT' }, 'actor-b'),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { statusCode: 409 } });
    expect(prisma.adminUser.update).toHaveBeenCalledTimes(1);
  });

  it('mexer num SUPPORT nao toma o lock nem abre transacao', async () => {
    const support = { ...adminBase, role: 'SUPPORT' };
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(support);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...support, isActive: false });
    await service.updateAdmin('uuid-1', { isActive: false }, 'other-actor');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('permite desativar um SUPERADMIN quando ha outro ativo', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(adminBase);
    (prisma.adminUser.count as jest.Mock).mockResolvedValue(2);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...adminBase, isActive: false });
    await expect(service.updateAdmin('uuid-1', { isActive: false }, 'other-actor')).resolves.toMatchObject({ isActive: false });
  });

  it('nao conta SUPERADMINs ao mexer num SUPPORT', async () => {
    const support = { ...adminBase, role: 'SUPPORT' };
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(support);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue({ ...support, isActive: false });
    await service.updateAdmin('uuid-1', { isActive: false }, 'other-actor');
    expect(prisma.adminUser.count).not.toHaveBeenCalled();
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

  it('encerra as sessoes do admin que teve a senha redefinida (ADM-02)', async () => {
    const admin = { id: 'uuid-1', email: 'a@a.com', role: 'SUPPORT', isActive: true, lastLoginAt: null, createdAt: new Date() };
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(admin);
    (prisma.adminUser.update as jest.Mock).mockResolvedValue(admin);

    await service.resetPassword('uuid-1', { newPassword: 'novaSenha123' }, 'actor-id');

    expect(revokeAllAdminSessions).toHaveBeenCalledWith('uuid-1');
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'admin.password_reset', payload: { sessionsRevoked: true } }),
    );
  });

  it('lança 404 para admin inexistente', async () => {
    (prisma.adminUser.findUnique as jest.Mock).mockResolvedValue(null);
    await expect(
      service.resetPassword('uuid-x', { newPassword: 'novaSenha123' }, 'actor-id'),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
