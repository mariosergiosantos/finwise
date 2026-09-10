import bcrypt from 'bcrypt';
import crypto from 'crypto';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    profile: { upsert: jest.fn() },
    refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  },
}));

jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));
jest.mock('./current-plan', () => ({ getCurrentPlanInfo: jest.fn() }));
jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn().mockResolvedValue(undefined) },
}));

import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo } from './current-plan';
import { notificationServiceClient } from '../../lib/notification-service.client';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService();
  });

  describe('buildAccessTokenClaims', () => {
    it('uses the effective plan type in the JWT payload', async () => {
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: 'FAMILY' });

      const result = await service.buildAccessTokenClaims('user-1', 'user@example.com');

      expect(result).toEqual({
        sub: 'user-1',
        email: 'user@example.com',
        planType: 'FAMILY',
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
    it('creates only the auth user and refresh token', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'new-user-id', email: 'user@example.com' });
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
    });

    it('sends a welcome e-mail with a per-user idempotency key', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'new-user-id', email: 'user@example.com' });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      await service.registerUser({
        email: 'user@example.com',
        password: 'password123',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-24T00:00:00Z',
      });

      expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          recipient: 'user@example.com',
          templateKey: 'welcome',
          idempotencyKey: 'welcome:new-user-id',
        }),
      );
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
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: 'FREE' });

      const result = await service.getMe('user-123');

      expect(result).toEqual(
        expect.objectContaining({
          id: 'user-123',
          currentPlan: { effectivePlanType: 'FREE' },
        }),
      );
    });
  });

  describe('changePassword', () => {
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

  describe('uploadAvatar', () => {
    it('persists the avatar for valid images', async () => {
      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});

      const result = await service.uploadAvatar('user-123', 'image/jpeg', Buffer.from('image-bytes'));

      expect(result).toEqual({
        avatarUrl: `data:image/jpeg;base64,${Buffer.from('image-bytes').toString('base64')}`,
      });
    });
  });
});
