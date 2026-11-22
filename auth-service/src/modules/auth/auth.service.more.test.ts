jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
    profile: { upsert: jest.fn() },
    refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn().mockResolvedValue(undefined) },
}));

jest.mock('../../lib/refresh-grace', () => ({
  reserveRefreshGrace: jest.fn().mockResolvedValue('reserved'),
  readRefreshGrace: jest.fn().mockResolvedValue(null),
  releaseRefreshGrace: jest.fn(),
}));

jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));
jest.mock('./current-plan', () => ({ getCurrentPlanInfo: jest.fn() }));
jest.mock('../../lib/notify-user', () => ({
  notifyUser: jest.fn().mockResolvedValue(undefined),
}));

import bcrypt from 'bcrypt';
import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo } from './current-plan';
import { AuthService } from './auth.service';

const service = new AuthService();

beforeEach(() => {
  jest.clearAllMocks();
  (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});
  (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: 'FREE' });
});

describe('getMe / getAuthenticatedUserResponse', () => {
  it('retorna null quando usuário não existe', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
    expect(await service.getMe('user-1')).toBeNull();
  });

  it('retorna null quando conta está deletada', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', deletedAt: new Date() });
    expect(await service.getMe('user-1')).toBeNull();
  });

  it('retorna usuário com currentPlan e sem deletedAt', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'a@x.com', createdAt: new Date(), profile: {}, deletedAt: null });
    const result = await service.getMe('user-1');
    expect(result).toMatchObject({ id: 'u1', currentPlan: { effectivePlanType: 'FREE' } });
    expect(result).not.toHaveProperty('deletedAt');
  });
});

describe('registerUser', () => {
  it('retorna alreadyExists quando email já cadastrado', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'u1' });
    expect(await service.registerUser({ email: 'a@x.com', password: 'p', currency: 'BRL', termsAcceptedAt: '2026-01-01' })).toEqual({ alreadyExists: true });
  });

  it('cria usuário e refresh token', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');
    (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'u1', email: 'a@x.com' });
    const result = await service.registerUser({ email: 'a@x.com', password: 'p', currency: 'BRL', termsAcceptedAt: '2026-01-01', termsVersion: 'v1' });
    expect(result).toMatchObject({ userId: 'u1', email: 'a@x.com' });
    expect((result as any).refreshToken).toEqual(expect.any(String));
    expect(prisma.refreshToken.create).toHaveBeenCalled();
  });
});

describe('loginUser', () => {
  it('invalidCredentials quando usuário inexistente', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
    expect(await service.loginUser('a@x.com', 'p')).toEqual({ invalidCredentials: true });
  });

  it('accountDeleted quando conta deletada', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'u1', deletedAt: new Date() });
    expect(await service.loginUser('a@x.com', 'p')).toEqual({ accountDeleted: true });
  });

  it('invalidCredentials quando senha incorreta', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'u1', deletedAt: null, password: 'h' });
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);
    expect(await service.loginUser('a@x.com', 'p')).toEqual({ invalidCredentials: true });
  });

  it('sucesso retorna refreshToken', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'u1', email: 'a@x.com', deletedAt: null, password: 'h' });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    const result = await service.loginUser('a@x.com', 'p');
    expect(result).toMatchObject({ userId: 'u1', email: 'a@x.com' });
  });
});

describe('refreshTokens', () => {
  it('invalidToken quando não encontrado/revogado/expirado', async () => {
    (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(null);
    expect(await service.refreshTokens('rt')).toEqual({ invalidToken: true });

    (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({ revoked: true, expiresAt: new Date(Date.now() + 1000) });
    expect(await service.refreshTokens('rt')).toEqual({ invalidToken: true });

    (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({ revoked: false, expiresAt: new Date(Date.now() - 1000) });
    expect(await service.refreshTokens('rt')).toEqual({ invalidToken: true });
  });

  it('userNotFound quando usuário ausente ou deletado', async () => {
    (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({ id: 'rt1', userId: 'u1', revoked: false, expiresAt: new Date(Date.now() + 10000) });
    (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
    expect(await service.refreshTokens('rt')).toEqual({ userNotFound: true });
  });

  it('sucesso revoga antigo e gera novo token', async () => {
    (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({ id: 'rt1', userId: 'u1', revoked: false, expiresAt: new Date(Date.now() + 10000) });
    (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.refreshToken.create as jest.Mock).mockResolvedValue({ id: 'rt2' });
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'a@x.com', deletedAt: null });
    const result = await service.refreshTokens('rt');
    expect(result).toMatchObject({ userId: 'u1', email: 'a@x.com' });
    expect((result as any).newRefreshToken).toEqual(expect.any(String));
  });
});

describe('updateProfile', () => {
  it('faz upsert e retorna usuário', async () => {
    (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'a@x.com', createdAt: new Date(), profile: {} });
    const result = await service.updateProfile('u1', 'Novo Nome');
    expect(prisma.profile.upsert).toHaveBeenCalled();
    expect(result).toMatchObject({ id: 'u1' });
  });

  it('lança erro quando usuário não encontrado após upsert', async () => {
    (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
    await expect(service.updateProfile('u1')).rejects.toThrow('User not found after profile update');
  });
});

describe('changePassword', () => {
  it('notFound quando usuário inexistente ou deletado', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ deletedAt: new Date() });
    expect(await service.changePassword('u1', 'old', 'new')).toEqual({ notFound: true });
  });

  it('wrongPassword quando senha atual incorreta', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', deletedAt: null, password: 'h' });
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);
    expect(await service.changePassword('u1', 'old', 'new')).toEqual({ wrongPassword: true });
  });

  it('ok atualiza a senha', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'u1@test.com', deletedAt: null, password: 'h' });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    (bcrypt.hash as jest.Mock).mockResolvedValue('newhash');
    (prisma.user.update as jest.Mock).mockResolvedValue({});
    (prisma.$transaction as jest.Mock).mockResolvedValue([]);
    expect(await service.changePassword('u1', 'old', 'new')).toEqual({ ok: true, refreshToken: expect.any(String) });
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { password: 'newhash' } });
  });
});

const REAL_PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const REAL_JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const HTML_BYTES = Buffer.from('<html><body><script>alert(1)</script></body></html>', 'utf-8');

describe('uploadAvatar', () => {
  it('invalidType para mimetype não permitido', async () => {
    expect(await service.uploadAvatar('u1', 'application/pdf', Buffer.from('x'))).toEqual({ invalidType: true });
  });

  it('tooLarge quando excede 2MB', async () => {
    const big = Buffer.alloc(2 * 1024 * 1024 + 1);
    expect(await service.uploadAvatar('u1', 'image/png', big)).toEqual({ tooLarge: true });
  });

  it('sucesso retorna data URL e faz upsert', async () => {
    (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
    const result = await service.uploadAvatar('u1', 'image/png', REAL_PNG_BYTES);
    expect((result as any).avatarUrl).toContain('data:image/png;base64,');
    expect(prisma.profile.upsert).toHaveBeenCalled();
  });

  it('invalidType quando o conteudo declarado como image/png e HTML (achado 11)', async () => {
    expect(await service.uploadAvatar('u1', 'image/png', HTML_BYTES)).toEqual({ invalidType: true });
    expect(prisma.profile.upsert).not.toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ avatarUrl: expect.stringContaining('html') }) }),
    );
  });

  it('invalidType quando o mimetype declarado nao bate com a assinatura real (jpeg declarado, PNG real)', async () => {
    expect(await service.uploadAvatar('u1', 'image/jpeg', REAL_PNG_BYTES)).toEqual({ invalidType: true });
  });

  it('sucesso para JPEG real declarado corretamente', async () => {
    (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
    const result = await service.uploadAvatar('u1', 'image/jpeg', REAL_JPEG_BYTES);
    expect((result as any).avatarUrl).toContain('data:image/jpeg;base64,');
  });
});

describe('getInternalUserById / getInternalUserByEmail', () => {
  it('busca por id', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1' });
    expect(await service.getInternalUserById('u1')).toEqual({ id: 'u1' });
    expect(prisma.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u1' } }));
  });

  it('busca por email', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValue({ id: 'u1', email: 'a@x.com' });
    expect(await service.getInternalUserByEmail('a@x.com')).toMatchObject({ email: 'a@x.com' });
    expect(prisma.user.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { email: { equals: 'a@x.com', mode: 'insensitive' } } }));
  });
});

describe('getInternalUsersByIds', () => {
  it('retorna id, email e displayName apenas de usuarios ativos', async () => {
    (prisma.user.findMany as jest.Mock).mockResolvedValue([
      { id: 'u1', email: 'a@x.com', profile: { displayName: 'Ana' } },
      { id: 'u2', email: 'b@x.com', profile: null },
    ]);

    expect(await service.getInternalUsersByIds(['u1', 'u2'])).toEqual([
      { id: 'u1', email: 'a@x.com', displayName: 'Ana' },
      { id: 'u2', email: 'b@x.com', displayName: null },
    ]);
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ['u1', 'u2'] }, deletedAt: null },
    }));
  });
});
