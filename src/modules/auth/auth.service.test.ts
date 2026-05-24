import crypto from 'crypto';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    profile: { upsert: jest.fn() },
    refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    plan: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    userSubscription: { findUnique: jest.fn(), create: jest.fn(), upsert: jest.fn() },
    familyGroup: { findUnique: jest.fn(), upsert: jest.fn() },
    familyMember: { findUnique: jest.fn() },
  },
}));

jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));
jest.mock('./current-plan', () => ({ getCurrentPlanInfo: jest.fn() }));

import bcrypt from 'bcrypt';
import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo } from './current-plan';
import { AuthService } from './auth.service';
import { PlanType } from '@prisma/client';

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService();
  });

  // ─── _hashToken (via revokeRefreshToken) ────────────────────────────────────

  describe('_hashToken (testado via revokeRefreshToken)', () => {
    it('produz SHA-256 determinístico — mesma entrada gera mesmo hash', async () => {
      const token = 'fixed-token-abc';
      const expectedHash = crypto.createHash('sha256').update(token).digest('hex');

      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      await service.revokeRefreshToken(token);

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: expectedHash, revoked: false },
        data: { revoked: true },
      });
    });
  });

  // ─── registerUser ────────────────────────────────────────────────────────────

  describe('registerUser', () => {
    it('retorna { userId, email, refreshToken } em caso de sucesso', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'new-user-id', email: 'user@example.com' });
      (prisma.plan.findUniqueOrThrow as jest.Mock).mockResolvedValue({ id: 'plan-free', type: 'FREE' });
      (prisma.userSubscription.create as jest.Mock).mockResolvedValue({});
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      const result = await service.registerUser({
        email: 'user@example.com',
        password: 'password123',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-14T00:00:00Z',
        termsVersion: 'v1',
      });

      expect(result).toEqual(
        expect.objectContaining({ userId: 'new-user-id', email: 'user@example.com', refreshToken: expect.any(String) }),
      );
    });

    it('chama prisma.user.create com profile nested create usando email.split("@")[0] como displayName', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'uid', email: 'joao@example.com' });
      (prisma.plan.findUniqueOrThrow as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.create as jest.Mock).mockResolvedValue({});
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      await service.registerUser({
        email: 'joao@example.com',
        password: 'pw',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-14T00:00:00Z',
      });

      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          profile: { create: { displayName: 'joao' } },
        }),
      });
    });

    it('chama prisma.plan.findUniqueOrThrow para o plano FREE', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'uid', email: 'u@e.com' });
      (prisma.plan.findUniqueOrThrow as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.create as jest.Mock).mockResolvedValue({});
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      await service.registerUser({
        email: 'u@e.com',
        password: 'pw',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-14T00:00:00Z',
      });

      expect(prisma.plan.findUniqueOrThrow).toHaveBeenCalledWith({ where: { type: 'FREE' } });
    });

    it('chama prisma.userSubscription.create e prisma.refreshToken.create', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'uid', email: 'u@e.com' });
      (prisma.plan.findUniqueOrThrow as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.create as jest.Mock).mockResolvedValue({});
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      await service.registerUser({
        email: 'u@e.com',
        password: 'pw',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-14T00:00:00Z',
      });

      expect(prisma.userSubscription.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ planId: 'plan-free', status: 'ACTIVE' }) }),
      );
      expect(prisma.refreshToken.create).toHaveBeenCalled();
    });

    it('retorna { alreadyExists: true } quando user já existe', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'existing' });

      const result = await service.registerUser({
        email: 'existing@example.com',
        password: 'pw',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-14T00:00:00Z',
      });

      expect(result).toEqual({ alreadyExists: true });
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  // ─── loginUser ───────────────────────────────────────────────────────────────

  describe('loginUser', () => {
    it('retorna { userId, email, refreshToken } em caso de sucesso', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        password: 'hashed-pw',
        deletedAt: null,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      const result = await service.loginUser('test@example.com', 'password123');

      expect(result).toEqual(
        expect.objectContaining({ userId: 'user-123', email: 'test@example.com', refreshToken: expect.any(String) }),
      );
    });

    it('retorna { invalidCredentials: true } quando user não encontrado', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.loginUser('ghost@example.com', 'pw');

      expect(result).toEqual({ invalidCredentials: true });
    });

    it('retorna { accountDeleted: true } quando user.deletedAt !== null e não chama bcrypt.compare', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'uid',
        email: 'deleted@example.com',
        password: 'hashed',
        deletedAt: new Date(),
      });

      const result = await service.loginUser('deleted@example.com', 'pw');

      expect(result).toEqual({ accountDeleted: true });
      expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('retorna { invalidCredentials: true } quando senha está errada', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'uid',
        email: 'test@example.com',
        password: 'hashed',
        deletedAt: null,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.loginUser('test@example.com', 'wrong-pw');

      expect(result).toEqual({ invalidCredentials: true });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  // ─── refreshTokens ───────────────────────────────────────────────────────────

  describe('refreshTokens', () => {
    const storedToken = {
      id: 'rt-1',
      userId: 'user-123',
      tokenHash: 'hash',
      revoked: false,
      expiresAt: new Date(Date.now() + 3_600_000),
    };

    it('retorna { userId, email, newRefreshToken } em caso de sucesso e rota o token', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(storedToken);
      (prisma.refreshToken.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'user-123', email: 'u@e.com' });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      const result = await service.refreshTokens('input-token');

      expect('newRefreshToken' in result).toBe(true);
      if ('newRefreshToken' in result) {
        expect(result.userId).toBe('user-123');
        expect(result.email).toBe('u@e.com');
        expect(result.newRefreshToken).toBeDefined();
      }
      expect(prisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'rt-1' },
        data: { revoked: true },
      });
    });

    it('newRefreshToken é diferente do token consumido (rotação)', async () => {
      const inputToken = 'original-token';
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(storedToken);
      (prisma.refreshToken.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'user-123', email: 'u@e.com' });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      const result = await service.refreshTokens(inputToken);

      if ('newRefreshToken' in result) {
        expect(result.newRefreshToken).not.toBe(inputToken);
      }
    });

    it('retorna { invalidToken: true } quando token não encontrado', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.refreshTokens('unknown-token');

      expect(result).toEqual({ invalidToken: true });
    });

    it('retorna { invalidToken: true } quando token está revogado', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({ ...storedToken, revoked: true });

      const result = await service.refreshTokens('revoked-token');

      expect(result).toEqual({ invalidToken: true });
    });

    it('retorna { invalidToken: true } quando token está expirado', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        ...storedToken,
        expiresAt: new Date(Date.now() - 1_000),
      });

      const result = await service.refreshTokens('expired-token');

      expect(result).toEqual({ invalidToken: true });
    });

    it('retorna { userNotFound: true } quando user não encontrado após revogar', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(storedToken);
      (prisma.refreshToken.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.refreshTokens('valid-but-orphan-token');

      expect(result).toEqual({ userNotFound: true });
    });
  });

  // ─── revokeRefreshToken ──────────────────────────────────────────────────────

  describe('revokeRefreshToken', () => {
    it('chama prisma.refreshToken.updateMany com tokenHash SHA-256 correto', async () => {
      const token = 'my-token-to-revoke';
      const expectedHash = crypto.createHash('sha256').update(token).digest('hex');
      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      await service.revokeRefreshToken(token);

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: expectedHash, revoked: false },
        data: { revoked: true },
      });
    });

    it('é idempotente — não lança exceção quando count=0', async () => {
      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

      await expect(service.revokeRefreshToken('nonexistent-token')).resolves.toBeUndefined();
    });
  });

  // ─── getMe ──────────────────────────────────────────────────────────────────

  describe('getMe', () => {
    it('retorna userResponse quando usuário existe e não está deletado', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: null,
      });
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ planType: 'FREE' });

      const result = await service.getMe('user-123');

      expect(result).not.toBeNull();
      expect(result?.id).toBe('user-123');
      expect(result?.currentPlan).toEqual({ planType: 'FREE' });
    });

    it('retorna null quando usuário não encontrado', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.getMe('ghost');

      expect(result).toBeNull();
    });

    it('retorna null quando usuário está soft-deleted', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'uid',
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: new Date(),
      });

      const result = await service.getMe('uid');

      expect(result).toBeNull();
    });
  });

  // ─── updateProfile ───────────────────────────────────────────────────────────

  describe('updateProfile', () => {
    it('chama prisma.profile.upsert e retorna user atualizado', async () => {
      const updatedUser = {
        id: 'user-123',
        email: 'u@e.com',
        createdAt: new Date(),
        profile: { displayName: 'Novo Nome' },
      };
      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(updatedUser);

      const result = await service.updateProfile('user-123', 'Novo Nome');

      expect(prisma.profile.upsert).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        create: { userId: 'user-123', displayName: 'Novo Nome' },
        update: { displayName: 'Novo Nome' },
      });
      expect(result).toEqual(updatedUser);
    });

    it('chama upsert com displayName undefined quando não fornecido', async () => {
      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'uid',
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
      });

      await service.updateProfile('uid');

      expect(prisma.profile.upsert).toHaveBeenCalledWith({
        where: { userId: 'uid' },
        create: { userId: 'uid', displayName: undefined },
        update: { displayName: undefined },
      });
    });
  });

  // ─── changePassword ──────────────────────────────────────────────────────────

  describe('changePassword', () => {
    it('retorna { ok: true } em caso de sucesso', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'uid', password: 'hashed-old' });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-new');
      (prisma.user.update as jest.Mock).mockResolvedValue({});

      const result = await service.changePassword('uid', 'old-pass', 'new-pass123');

      expect(result).toEqual({ ok: true });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'uid' },
        data: { password: 'hashed-new' },
      });
    });

    it('retorna { notFound: true } quando user não encontrado', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.changePassword('ghost', 'pass', 'newpass123');

      expect(result).toEqual({ notFound: true });
      expect(bcrypt.compare).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('retorna { wrongPassword: true } quando bcrypt.compare retorna false e não chama update', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'uid', password: 'hashed' });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.changePassword('uid', 'wrong-pass', 'newpass123');

      expect(result).toEqual({ wrongPassword: true });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  // ─── updateCurrentPlan ───────────────────────────────────────────────────────

  describe('updateCurrentPlan', () => {
    const userId = 'user-123';

    it('retorna { planNotFound: true } quando plan é null', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.updateCurrentPlan(userId, PlanType.PRO);

      expect(result).toEqual({ planNotFound: true });
    });

    it('retorna { planNotFound: true } quando plan.isActive é false', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'pid', type: 'PRO', isActive: false });
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.updateCurrentPlan(userId, PlanType.PRO);

      expect(result).toEqual({ planNotFound: true });
    });

    it('retorna { userNotFound: true } quando _getAuthenticatedUserResponse retorna null', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'pid', type: 'PRO', isActive: true });
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.updateCurrentPlan(userId, PlanType.PRO);

      expect(result).toEqual({ userNotFound: true });
    });

    it('hadTrial é preservado quando existingSubscription.status === TRIAL', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'pid', type: 'PRO', isActive: true });
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        hadTrial: false,
        status: 'TRIAL',
      });
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: userId,
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: null,
      });
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ planType: 'PRO' });

      await service.updateCurrentPlan(userId, PlanType.PRO);

      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ hadTrial: true }),
          update: expect.objectContaining({ hadTrial: true }),
        }),
      );
    });

    it('preserva hadTrial quando existingSubscription.hadTrial = true e status = ACTIVE', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', type: 'PRO', isActive: true });
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        hadTrial: true,
        status: 'ACTIVE',
      });
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: userId,
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: null,
      });
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ planType: 'PRO' });

      const result = await service.updateCurrentPlan(userId, PlanType.PRO);

      expect('userResponse' in result).toBe(true);
      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ hadTrial: true }),
          update: expect.objectContaining({ hadTrial: true }),
        }),
      );
    });

    it('chama familyGroup.upsert quando plan.type === FAMILY', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'pid', type: 'FAMILY', isActive: true });
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: userId,
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: null,
      });
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ planType: 'FAMILY' });

      await service.updateCurrentPlan(userId, PlanType.FAMILY);

      expect(prisma.familyGroup.upsert).toHaveBeenCalledWith({
        where: { ownerId: userId },
        create: { ownerId: userId, maxMembers: 4 },
        update: { maxMembers: 4 },
      });
    });

    it('NÃO chama familyGroup.upsert para PRO', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'pid', type: 'PRO', isActive: true });
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: userId,
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: null,
      });
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ planType: 'PRO' });

      await service.updateCurrentPlan(userId, PlanType.PRO);

      expect(prisma.familyGroup.upsert).not.toHaveBeenCalled();
    });
  });

  // ─── uploadAvatar ─────────────────────────────────────────────────────────────

  describe('uploadAvatar', () => {
    it('retorna { invalidType: true } para application/pdf', async () => {
      const result = await service.uploadAvatar('uid', 'application/pdf', Buffer.alloc(512));
      expect(result).toEqual({ invalidType: true });
    });

    it('retorna { tooLarge: true } para buffer > 2MB', async () => {
      const bigBuffer = Buffer.alloc(2 * 1024 * 1024 + 1);
      const result = await service.uploadAvatar('uid', 'image/jpeg', bigBuffer);
      expect(result).toEqual({ tooLarge: true });
    });

    it('retorna { avatarUrl } com formato data:image/jpeg;base64,...', async () => {
      const buffer = Buffer.from('fake-image-data');
      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});

      const result = await service.uploadAvatar('uid', 'image/jpeg', buffer);

      const expectedUrl = `data:image/jpeg;base64,${buffer.toString('base64')}`;
      expect(result).toEqual({ avatarUrl: expectedUrl });
      expect(prisma.profile.upsert).toHaveBeenCalledWith({
        where: { userId: 'uid' },
        create: { userId: 'uid', avatarUrl: expectedUrl },
        update: { avatarUrl: expectedUrl },
      });
    });
  });
});
