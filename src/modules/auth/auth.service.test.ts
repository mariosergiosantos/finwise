import bcrypt from 'bcrypt';
import crypto from 'crypto';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
    profile: { upsert: jest.fn() },
    refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  },
}));

jest.mock('../../lib/billing-prisma', () => ({
  billingPrisma: {
    plan: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    userSubscription: { findUnique: jest.fn(), create: jest.fn(), upsert: jest.fn() },
    familyGroup: { findUnique: jest.fn(), upsert: jest.fn() },
  },
}));

jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));
jest.mock('./current-plan', () => ({ getCurrentPlanInfo: jest.fn() }));

import { PlanType } from '../../generated/billing-client';
import { billingPrisma } from '../../lib/billing-prisma';
import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo } from './current-plan';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService();
  });

  describe('buildAccessTokenClaims', () => {
    it('uses the effective plan type in the JWT payload', async () => {
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.FAMILY });

      const result = await service.buildAccessTokenClaims('user-1', 'user@example.com');

      expect(result).toEqual({
        sub: 'user-1',
        email: 'user@example.com',
        planType: PlanType.FAMILY,
      });
    });
  });

  describe('revokeRefreshToken', () => {
    it('hashes the token with SHA-256 before revoking it', async () => {
      const token = 'refresh-token-123';
      const expectedHash = crypto.createHash('sha256').update(token).digest('hex');

      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      await service.revokeRefreshToken(token);

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: expectedHash, revoked: false },
        data: { revoked: true },
      });
    });
  });

  describe('registerUser', () => {
    it('creates the auth user, billing subscription, and refresh token', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'new-user-id', email: 'user@example.com' });
      (billingPrisma.plan.findUniqueOrThrow as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (billingPrisma.userSubscription.create as jest.Mock).mockResolvedValue({});
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      const result = await service.registerUser({
        email: 'user@example.com',
        password: 'password123',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-24T00:00:00Z',
        termsVersion: 'v1',
      });

      expect(result).toEqual(
        expect.objectContaining({
          userId: 'new-user-id',
          email: 'user@example.com',
          refreshToken: expect.any(String),
        }),
      );
      expect(billingPrisma.userSubscription.create).toHaveBeenCalledWith({
        data: {
          userId: 'new-user-id',
          planId: 'plan-free',
          status: 'ACTIVE',
        },
      });
    });

    it('compensates the auth user when the billing write fails', async () => {
      const error = new Error('billing unavailable');
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'new-user-id', email: 'user@example.com' });
      (billingPrisma.plan.findUniqueOrThrow as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (billingPrisma.userSubscription.create as jest.Mock).mockRejectedValue(error);
      (prisma.user.delete as jest.Mock).mockResolvedValue({});

      await expect(
        service.registerUser({
          email: 'user@example.com',
          password: 'password123',
          currency: 'BRL',
          termsAcceptedAt: '2026-05-24T00:00:00Z',
        }),
      ).rejects.toThrow('billing unavailable');

      expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'new-user-id' } });
    });

    it('returns alreadyExists when the email is already present', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'existing' });

      const result = await service.registerUser({
        email: 'existing@example.com',
        password: 'password123',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-24T00:00:00Z',
      });

      expect(result).toEqual({ alreadyExists: true });
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('loginUser', () => {
    it('returns refresh token on successful login', async () => {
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
        expect.objectContaining({
          userId: 'user-123',
          email: 'test@example.com',
          refreshToken: expect.any(String),
        }),
      );
    });

    it('returns invalidCredentials when the user does not exist', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.loginUser('ghost@example.com', 'password123');

      expect(result).toEqual({ invalidCredentials: true });
    });

    it('returns accountDeleted when the user is soft-deleted', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        password: 'hashed-pw',
        deletedAt: new Date(),
      });

      const result = await service.loginUser('test@example.com', 'password123');

      expect(result).toEqual({ accountDeleted: true });
      expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('returns invalidCredentials when the password does not match', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        password: 'hashed-pw',
        deletedAt: null,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.loginUser('test@example.com', 'wrong-password');

      expect(result).toEqual({ invalidCredentials: true });
    });
  });

  describe('refreshTokens', () => {
    const storedToken = {
      id: 'rt-1',
      userId: 'user-123',
      tokenHash: 'hash',
      revoked: false,
      expiresAt: new Date(Date.now() + 3_600_000),
    };

    it('rotates the refresh token when it is valid', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(storedToken);
      (prisma.refreshToken.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'user-123', email: 'u@e.com', deletedAt: null });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      const result = await service.refreshTokens('input-token');

      expect(result).toEqual(
        expect.objectContaining({
          userId: 'user-123',
          email: 'u@e.com',
          newRefreshToken: expect.any(String),
        }),
      );
      expect(prisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'rt-1' },
        data: { revoked: true },
      });
    });

    it('returns invalidToken when the token does not exist', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.refreshTokens('unknown-token');

      expect(result).toEqual({ invalidToken: true });
    });

    it('returns invalidToken when the token is revoked', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        ...storedToken,
        revoked: true,
      });

      const result = await service.refreshTokens('revoked-token');

      expect(result).toEqual({ invalidToken: true });
    });

    it('returns invalidToken when the token is expired', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        ...storedToken,
        expiresAt: new Date(Date.now() - 1_000),
      });

      const result = await service.refreshTokens('expired-token');

      expect(result).toEqual({ invalidToken: true });
    });

    it('returns userNotFound when the user was deleted after the token was issued', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(storedToken);
      (prisma.refreshToken.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'u@e.com',
        deletedAt: new Date(),
      });

      const result = await service.refreshTokens('input-token');

      expect(result).toEqual({ userNotFound: true });
    });
  });

  describe('getMe', () => {
    it('returns the authenticated user response with currentPlan', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: null,
      });
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.FREE });

      const result = await service.getMe('user-123');

      expect(result).toEqual(
        expect.objectContaining({
          id: 'user-123',
          currentPlan: { effectivePlanType: PlanType.FREE },
        }),
      );
    });

    it('returns null when the user is missing', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.getMe('missing-user')).resolves.toBeNull();
    });
  });

  describe('updateProfile', () => {
    it('updates the profile and returns the user snapshot', async () => {
      const user = {
        id: 'user-123',
        email: 'u@e.com',
        createdAt: new Date(),
        profile: { displayName: 'Novo Nome' },
      };

      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(user);

      await expect(service.updateProfile('user-123', 'Novo Nome')).resolves.toEqual(user);
    });

    it('throws when the user cannot be reloaded after the upsert', async () => {
      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.updateProfile('user-123', 'Novo Nome')).rejects.toThrow(
        'User not found after profile update',
      );
    });
  });

  describe('changePassword', () => {
    it('returns notFound when the user does not exist', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.changePassword('user-123', 'old', 'new')).resolves.toEqual({ notFound: true });
    });

    it('returns wrongPassword when the current password is invalid', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        password: 'hashed-old',
        deletedAt: null,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.changePassword('user-123', 'old', 'new')).resolves.toEqual({ wrongPassword: true });
    });

    it('updates the password when the current password is valid', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        password: 'hashed-old',
        deletedAt: null,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-new');
      (prisma.user.update as jest.Mock).mockResolvedValue({});

      await expect(service.changePassword('user-123', 'old', 'new')).resolves.toEqual({ ok: true });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        data: { password: 'hashed-new' },
      });
    });
  });

  describe('updateCurrentPlan', () => {
    it('preserves hadTrial and upserts the billing subscription', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', type: PlanType.PRO, isActive: true });
      (billingPrisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        hadTrial: true,
        status: 'ACTIVE',
      });
      (billingPrisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: null,
      });
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.PRO });

      const result = await service.updateCurrentPlan('user-123', PlanType.PRO);

      expect('userResponse' in result).toBe(true);
      expect(billingPrisma.userSubscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ hadTrial: true }),
          update: expect.objectContaining({ hadTrial: true }),
        }),
      );
    });

    it('creates the family group when the selected plan is FAMILY', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-family', type: PlanType.FAMILY, isActive: true });
      (billingPrisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
      (billingPrisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (billingPrisma.familyGroup.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'u@e.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: null,
      });
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: PlanType.FAMILY });

      await service.updateCurrentPlan('user-123', PlanType.FAMILY);

      expect(billingPrisma.familyGroup.upsert).toHaveBeenCalledWith({
        where: { ownerId: 'user-123' },
        create: { ownerId: 'user-123', maxMembers: 4 },
        update: { maxMembers: 4 },
      });
    });

    it('returns planNotFound when the billing plan is inactive', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue({
        id: 'plan-pro',
        type: PlanType.PRO,
        isActive: false,
      });
      (billingPrisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.updateCurrentPlan('user-123', PlanType.PRO)).resolves.toEqual({ planNotFound: true });
    });

    it('returns userNotFound when the auth user no longer exists', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue({
        id: 'plan-pro',
        type: PlanType.PRO,
        isActive: true,
      });
      (billingPrisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
      (billingPrisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.updateCurrentPlan('user-123', PlanType.PRO)).resolves.toEqual({ userNotFound: true });
    });
  });

  describe('uploadAvatar', () => {
    it('returns invalidType for unsupported mime types', async () => {
      await expect(service.uploadAvatar('user-123', 'application/pdf', Buffer.alloc(10))).resolves.toEqual({
        invalidType: true,
      });
    });

    it('returns tooLarge for payloads larger than 2 MB', async () => {
      await expect(
        service.uploadAvatar('user-123', 'image/jpeg', Buffer.alloc(2 * 1024 * 1024 + 1)),
      ).resolves.toEqual({ tooLarge: true });
    });

    it('persists the avatar for valid images', async () => {
      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});

      const result = await service.uploadAvatar('user-123', 'image/jpeg', Buffer.from('image-bytes'));

      expect(result).toEqual({
        avatarUrl: `data:image/jpeg;base64,${Buffer.from('image-bytes').toString('base64')}`,
      });
    });
  });

  describe('getInternalUserById', () => {
    it('returns the internal user snapshot', async () => {
      const user = {
        id: 'user-123',
        email: 'u@e.com',
        deletedAt: null,
        purgeScheduledAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(user);

      await expect(service.getInternalUserById('user-123')).resolves.toEqual(user);
    });
  });
});
