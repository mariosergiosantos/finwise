import crypto from 'crypto';
import { AuthController } from './auth.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import bcrypt from 'bcrypt';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    profile: {
      upsert: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    plan: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    userSubscription: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      create: jest.fn(),
    },
    familyMember: {
      findUnique: jest.fn(),
    },
    familyGroup: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  },
}));

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

// Token opaco fixo para usar nos testes de refresh/logout
const TEST_REFRESH_TOKEN = 'a'.repeat(80);
const TEST_TOKEN_HASH = crypto.createHash('sha256').update(TEST_REFRESH_TOKEN).digest('hex');

const BASE_STORED_TOKEN = {
  id: 'rt-123',
  userId: 'user-123',
  tokenHash: TEST_TOKEN_HASH,
  expiresAt: new Date(Date.now() + 3_600_000), // 1h no futuro
  revoked: false,
  createdAt: new Date(),
};

describe('AuthController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
    mockReply.jwtSign = jest.fn().mockResolvedValue('valid-token');
    (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({});
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-free',
      type: 'FREE',
      isActive: true,
    });
    (prisma.plan.findUniqueOrThrow as jest.Mock).mockResolvedValue({ id: 'plan-free', type: 'FREE', isActive: true });
    (prisma.userSubscription.create as jest.Mock).mockResolvedValue({});
  });

  // ---------------------------------------------------------------------------
  describe('register', () => {
    it('should register a new user and return token + refreshToken', async () => {
      mockRequest.body = {
        email: 'test@example.com',
        password: 'password123',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-14T00:00:00Z',
        termsVersion: 'v1',
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed_password');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'user-123', email: 'test@example.com' });

      await AuthController.register(mockRequest, mockReply);

      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: 'test@example.com',
          password: 'hashed_password',
          termsAcceptedAt: new Date('2026-05-14T00:00:00Z'),
          termsVersion: 'v1',
          profile: { create: { displayName: 'test' } },
        },
      });
      expect(prisma.refreshToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user-123',
            tokenHash: expect.any(String),
            expiresAt: expect.any(Date),
          }),
        })
      );
      expect(prisma.plan.findUniqueOrThrow).toHaveBeenCalledWith({ where: { type: 'FREE' } });
      expect(prisma.userSubscription.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ planId: 'plan-free', status: 'ACTIVE' }),
        })
      );
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          token: 'valid-token',
          refreshToken: expect.any(String),
        })
      );
    });

    it('should return 400 when user already exists', async () => {
      mockRequest.body = {
        email: 'existing@example.com',
        password: 'password123',
        termsAcceptedAt: '2026-05-14T00:00:00Z',
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'existing-user' });

      await AuthController.register(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'User already exists.' });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('should throw validation error when termsAcceptedAt is missing', async () => {
      mockRequest.body = { email: 'test@example.com', password: 'password123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(AuthController.register(mockRequest, mockReply)).rejects.toThrow();
    });

    it('should throw validation error when termsAcceptedAt is not a valid date', async () => {
      mockRequest.body = { email: 'test@example.com', password: 'password123', termsAcceptedAt: 'not-a-date' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(AuthController.register(mockRequest, mockReply)).rejects.toThrow();
    });

    it('should throw when database insertion fails', async () => {
      mockRequest.body = { email: 'test@example.com', password: 'password123', termsAcceptedAt: '2026-05-14T00:00:00Z' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed_password');
      (prisma.user.create as jest.Mock).mockRejectedValue(new Error('Database error'));

      await expect(AuthController.register(mockRequest, mockReply)).rejects.toThrow('Database error');
    });
  });

  // ---------------------------------------------------------------------------
  describe('login', () => {
    it('should return token and refreshToken on success', async () => {
      mockRequest.body = { email: 'test@example.com', password: 'password123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        password: 'hashed_password',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await AuthController.login(mockRequest, mockReply);

      expect(prisma.refreshToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ userId: 'user-123' }),
        })
      );
      expect(mockReply.status).toHaveBeenCalledWith(200);
      expect(mockReply.send).toHaveBeenCalledWith({
        token: 'valid-token',
        refreshToken: expect.any(String),
      });
    });

    it('should return 400 when user not found', async () => {
      mockRequest.body = { email: 'ghost@example.com', password: 'password123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await AuthController.login(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid credentials.' });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('should return 400 on wrong password', async () => {
      mockRequest.body = { email: 'test@example.com', password: 'wrong' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        password: 'hashed_password',
        deletedAt: null,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await AuthController.login(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid credentials.' });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('should return 400 when account has been soft-deleted', async () => {
      mockRequest.body = { email: 'deleted@example.com', password: 'password123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'deleted@example.com',
        password: 'hashed_password',
        deletedAt: new Date(),
      });

      await AuthController.login(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid credentials.' });
      expect(bcrypt.compare).not.toHaveBeenCalled();
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  describe('refresh', () => {
    it('should return new token pair and revoke the old refresh token', async () => {
      mockRequest.body = { refreshToken: TEST_REFRESH_TOKEN };

      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(BASE_STORED_TOKEN);
      (prisma.refreshToken.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'user-123', email: 'test@example.com' });

      await AuthController.refresh(mockRequest, mockReply);

      expect(prisma.refreshToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: TEST_TOKEN_HASH },
      });
      expect(prisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'rt-123' },
        data: { revoked: true },
      });
      expect(prisma.refreshToken.create).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(200);
      expect(mockReply.send).toHaveBeenCalledWith({
        token: 'valid-token',
        refreshToken: expect.any(String),
      });
    });

    it('should return a refreshToken different from the consumed one (rotation)', async () => {
      mockRequest.body = { refreshToken: TEST_REFRESH_TOKEN };

      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(BASE_STORED_TOKEN);
      (prisma.refreshToken.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'user-123', email: 'test@example.com' });

      await AuthController.refresh(mockRequest, mockReply);

      const sentPayload = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sentPayload.refreshToken).not.toBe(TEST_REFRESH_TOKEN);
    });

    it('should return 401 when token is not found in DB', async () => {
      mockRequest.body = { refreshToken: TEST_REFRESH_TOKEN };

      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(null);

      await AuthController.refresh(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(401);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid or expired refresh token.' });
      expect(prisma.refreshToken.update).not.toHaveBeenCalled();
    });

    it('should return 401 when token is already revoked', async () => {
      mockRequest.body = { refreshToken: TEST_REFRESH_TOKEN };

      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        ...BASE_STORED_TOKEN,
        revoked: true,
      });

      await AuthController.refresh(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(401);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid or expired refresh token.' });
    });

    it('should return 401 when token is expired', async () => {
      mockRequest.body = { refreshToken: TEST_REFRESH_TOKEN };

      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        ...BASE_STORED_TOKEN,
        expiresAt: new Date(Date.now() - 1_000), // 1s no passado
      });

      await AuthController.refresh(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(401);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid or expired refresh token.' });
    });

    it('should return 401 when the associated user no longer exists', async () => {
      mockRequest.body = { refreshToken: TEST_REFRESH_TOKEN };

      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(BASE_STORED_TOKEN);
      (prisma.refreshToken.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await AuthController.refresh(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(401);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'User not found.' });
    });
  });

  // ---------------------------------------------------------------------------
  describe('logout', () => {
    it('should revoke the refresh token and return 204', async () => {
      mockRequest.body = { refreshToken: TEST_REFRESH_TOKEN };

      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      await AuthController.logout(mockRequest, mockReply);

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: TEST_TOKEN_HASH, revoked: false },
        data: { revoked: true },
      });
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalled();
    });

    it('should return 204 even when token was not found (idempotent)', async () => {
      mockRequest.body = { refreshToken: TEST_REFRESH_TOKEN };

      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

      await AuthController.logout(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(204);
    });
  });

  // ---------------------------------------------------------------------------
  describe('me', () => {
    it('should return the authenticated user data with fallback free plan info', async () => {
      mockRequest.user = { sub: 'user-123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'test' },
        deletedAt: null,
      });

      await AuthController.me(mockRequest, mockReply);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        select: { id: true, email: true, createdAt: true, profile: true, deletedAt: true },
      });
      const sentPayload = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sentPayload).toMatchObject({ id: 'user-123', email: 'test@example.com' });
      expect(sentPayload.deletedAt).toBeUndefined();
      expect(sentPayload.currentPlan).toEqual({
        planType: 'FREE',
        effectivePlanType: 'FREE',
        planName: 'Gratuito',
        status: 'ACTIVE',
        features: [
          { featureKey: 'transactions_per_month', limit: 50 },
          { featureKey: 'budgets_active', limit: 3 },
        ],
        hadTrial: false,
        trialEndsAt: null,
        daysLeftInTrial: null,
        isFamilyMember: false,
        familyGroupId: null,
        isFamilyOwner: false,
      });
    });

    it('should return 404 when user account is soft-deleted', async () => {
      mockRequest.user = { sub: 'user-123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'deleted@example.com',
        createdAt: new Date(),
        profile: null,
        deletedAt: new Date(),
      });

      await AuthController.me(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'User not found.' });
    });

    it('should return 404 when user not found', async () => {
      mockRequest.user = { sub: 'ghost-id' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await AuthController.me(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'User not found.' });
    });

    it('should return persisted subscription info when the user has an active plan', async () => {
      mockRequest.user = { sub: 'user-123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'test' },
        deletedAt: null,
      });

      const trialEndsAt = new Date(Date.now() + 3 * 86_400_000);
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        userId: 'user-123',
        status: 'TRIAL',
        hadTrial: true,
        trialEndsAt,
        plan: {
          type: 'PRO',
          name: 'Pro',
          features: [
            { featureKey: 'ai_categorization', limit: null },
            { featureKey: 'advanced_analytics', limit: null },
          ],
        },
      });

      await AuthController.me(mockRequest, mockReply);

      const sentPayload = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sentPayload.currentPlan).toMatchObject({
        planType: 'PRO',
        effectivePlanType: 'PRO',
        planName: 'Pro',
        status: 'TRIAL',
        hadTrial: true,
        trialEndsAt: trialEndsAt.toISOString(),
        isFamilyMember: false,
        familyGroupId: null,
        isFamilyOwner: false,
      });
      expect(sentPayload.currentPlan.features).toEqual([
        { featureKey: 'ai_categorization', limit: null },
        { featureKey: 'advanced_analytics', limit: null },
      ]);
      expect(sentPayload.currentPlan.daysLeftInTrial).toBeGreaterThanOrEqual(1);
    });

    it('should inherit effective family features for active family members on free plan', async () => {
      mockRequest.user = { sub: 'user-123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'test' },
        deletedAt: null,
      });

      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
        familyGroupId: 'family-group-1',
        status: 'ACTIVE',
        familyGroup: {
          owner: {
            subscription: {
              plan: {
                type: 'FAMILY',
                features: [
                  { featureKey: 'family_members', limit: 4 },
                  { featureKey: 'advanced_analytics', limit: null },
                  { featureKey: 'invoice_parsing', limit: null },
                ],
              },
            },
          },
        },
      });

      await AuthController.me(mockRequest, mockReply);

      const sentPayload = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sentPayload.currentPlan).toMatchObject({
        planType: 'FREE',
        effectivePlanType: 'FAMILY',
        planName: 'Gratuito',
        status: 'ACTIVE',
        isFamilyMember: true,
        familyGroupId: 'family-group-1',
        isFamilyOwner: false,
      });
      expect(sentPayload.currentPlan.features).toEqual([
        { featureKey: 'advanced_analytics', limit: null },
        { featureKey: 'invoice_parsing', limit: null },
      ]);
    });
  });

  // ---------------------------------------------------------------------------
  describe('updateMe', () => {
    it('should update displayName and return updated user', async () => {
      mockRequest.user = { sub: 'user-123' };
      mockRequest.body = { displayName: 'Novo Nome' };

      const updatedUser = {
        id: 'user-123',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'Novo Nome', avatarUrl: null },
      };

      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(updatedUser);

      await AuthController.updateMe(mockRequest, mockReply);

      expect(prisma.profile.upsert).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        create: { userId: 'user-123', displayName: 'Novo Nome' },
        update: { displayName: 'Novo Nome' },
      });
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        select: { id: true, email: true, createdAt: true, profile: true },
      });
      expect(mockReply.send).toHaveBeenCalledWith(updatedUser);
    });

    it('should update with undefined displayName when body is empty', async () => {
      mockRequest.user = { sub: 'user-123' };
      mockRequest.body = {};

      const existingUser = {
        id: 'user-123',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'Nome Anterior', avatarUrl: null },
      };

      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(existingUser);

      await AuthController.updateMe(mockRequest, mockReply);

      expect(prisma.profile.upsert).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        create: { userId: 'user-123', displayName: undefined },
        update: { displayName: undefined },
      });
      expect(mockReply.send).toHaveBeenCalledWith(existingUser);
    });
  });

  // ---------------------------------------------------------------------------
  describe('changePassword', () => {
    it('should change password and return 204', async () => {
      mockRequest.user = { sub: 'user-123' };
      mockRequest.body = { currentPassword: 'old-pass', newPassword: 'new-pass123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        password: 'hashed-old-pass',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-new-pass');
      (prisma.user.update as jest.Mock).mockResolvedValue({});

      await AuthController.changePassword(mockRequest, mockReply);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: 'user-123' } });
      expect(bcrypt.compare).toHaveBeenCalledWith('old-pass', 'hashed-old-pass');
      expect(bcrypt.hash).toHaveBeenCalledWith('new-pass123', 10);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        data: { password: 'hashed-new-pass' },
      });
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalled();
    });

    it('should return 404 when user not found', async () => {
      mockRequest.user = { sub: 'ghost-id' };
      mockRequest.body = { currentPassword: 'pass', newPassword: 'newpass123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await AuthController.changePassword(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'User not found.' });
      expect(bcrypt.compare).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('should return 400 when current password is wrong', async () => {
      mockRequest.user = { sub: 'user-123' };
      mockRequest.body = { currentPassword: 'wrong-pass', newPassword: 'newpass123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        password: 'hashed-correct-pass',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await AuthController.changePassword(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Senha atual incorreta.' });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  describe('updateCurrentPlan', () => {
    it('should persist the selected plan and return the updated currentPlan', async () => {
      mockRequest.user = { sub: 'user-123' };
      mockRequest.body = { planType: 'PRO' };

      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
        id: 'plan-pro',
        type: 'PRO',
        isActive: true,
      });
      (prisma.userSubscription.findUnique as jest.Mock)
        .mockResolvedValueOnce({ hadTrial: false, status: 'ACTIVE' })
        .mockResolvedValueOnce({
          userId: 'user-123',
          status: 'ACTIVE',
          hadTrial: false,
          trialEndsAt: null,
          plan: {
            type: 'PRO',
            name: 'Pro',
            features: [{ featureKey: 'advanced_analytics', limit: null }],
          },
        });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'test' },
        deletedAt: null,
      });

      await AuthController.updateCurrentPlan(mockRequest, mockReply);

      expect(prisma.plan.findUnique).toHaveBeenCalledWith({
        where: { type: 'PRO' },
        select: { id: true, type: true, isActive: true },
      });
      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        create: {
          userId: 'user-123',
          planId: 'plan-pro',
          status: 'ACTIVE',
          trialEndsAt: null,
          hadTrial: false,
        },
        update: {
          planId: 'plan-pro',
          status: 'ACTIVE',
          trialEndsAt: null,
          hadTrial: false,
        },
      });

      const sentPayload = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sentPayload.currentPlan).toMatchObject({
        planType: 'PRO',
        effectivePlanType: 'PRO',
        planName: 'Pro',
        status: 'ACTIVE',
      });
    });

    it('should create or update the family group when selecting FAMILY', async () => {
      mockRequest.user = { sub: 'user-123' };
      mockRequest.body = { planType: 'FAMILY' };

      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
        id: 'plan-family',
        type: 'FAMILY',
        isActive: true,
      });
      (prisma.userSubscription.findUnique as jest.Mock)
        .mockResolvedValueOnce({ hadTrial: true, status: 'TRIAL' })
        .mockResolvedValueOnce({
          userId: 'user-123',
          status: 'ACTIVE',
          hadTrial: true,
          trialEndsAt: null,
          plan: {
            type: 'FAMILY',
            name: 'Família',
            features: [{ featureKey: 'family_members', limit: 4 }],
          },
        });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'test' },
        deletedAt: null,
      });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ id: 'family-group-1' });

      await AuthController.updateCurrentPlan(mockRequest, mockReply);

      expect(prisma.familyGroup.upsert).toHaveBeenCalledWith({
        where: { ownerId: 'user-123' },
        create: { ownerId: 'user-123', maxMembers: 4 },
        update: { maxMembers: 4 },
      });
      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ hadTrial: true }),
          update: expect.objectContaining({ hadTrial: true }),
        }),
      );
    });

    it('should return 404 when the selected plan does not exist', async () => {
      mockRequest.user = { sub: 'user-123' };
      mockRequest.body = { planType: 'PRO' };

      (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

      await AuthController.updateCurrentPlan(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Plano não encontrado.' });
      expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  describe('uploadAvatar', () => {
    it('should store avatar and return avatarUrl for a valid JPEG', async () => {
      mockRequest.user = { sub: 'user-123' };
      const imageBuffer = Buffer.alloc(1024); // 1 KB
      mockRequest.file = jest.fn().mockResolvedValue({
        mimetype: 'image/jpeg',
        toBuffer: jest.fn().mockResolvedValue(imageBuffer),
      });

      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});

      await AuthController.uploadAvatar(mockRequest, mockReply);

      expect(prisma.profile.upsert).toHaveBeenCalledWith({
        where: { userId: 'user-123' },
        create: { userId: 'user-123', avatarUrl: expect.stringContaining('data:image/jpeg;base64,') },
        update: { avatarUrl: expect.stringContaining('data:image/jpeg;base64,') },
      });
      expect(mockReply.send).toHaveBeenCalledWith({
        avatarUrl: expect.stringContaining('data:image/jpeg;base64,'),
      });
    });

    it('should return 400 when no file is sent', async () => {
      mockRequest.user = { sub: 'user-123' };
      mockRequest.file = jest.fn().mockResolvedValue(null);

      await AuthController.uploadAvatar(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Nenhum arquivo enviado.' });
      expect(prisma.profile.upsert).not.toHaveBeenCalled();
    });

    it('should return 400 for unsupported mime type', async () => {
      mockRequest.user = { sub: 'user-123' };
      mockRequest.file = jest.fn().mockResolvedValue({
        mimetype: 'application/pdf',
        toBuffer: jest.fn(),
      });

      await AuthController.uploadAvatar(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({
        message: 'Tipo de arquivo não suportado. Use JPEG, PNG, GIF ou WebP.',
      });
      expect(prisma.profile.upsert).not.toHaveBeenCalled();
    });

    it('should return 400 when file exceeds 2 MB', async () => {
      mockRequest.user = { sub: 'user-123' };
      const oversizedBuffer = Buffer.alloc(2 * 1024 * 1024 + 1); // 2 MB + 1 byte
      mockRequest.file = jest.fn().mockResolvedValue({
        mimetype: 'image/png',
        toBuffer: jest.fn().mockResolvedValue(oversizedBuffer),
      });

      await AuthController.uploadAvatar(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Arquivo muito grande. Máximo 2 MB.' });
      expect(prisma.profile.upsert).not.toHaveBeenCalled();
    });

    it('should accept WebP and PNG mime types', async () => {
      const validTypes = ['image/png', 'image/gif', 'image/webp'];

      for (const mimetype of validTypes) {
        jest.clearAllMocks();
        mockRequest.user = { sub: 'user-123' };
        mockRequest.file = jest.fn().mockResolvedValue({
          mimetype,
          toBuffer: jest.fn().mockResolvedValue(Buffer.alloc(512)),
        });
        (prisma.profile.upsert as jest.Mock).mockResolvedValue({});

        await AuthController.uploadAvatar(mockRequest, mockReply);

        expect(mockReply.send).toHaveBeenCalledWith({
          avatarUrl: expect.stringContaining(`data:${mimetype};base64,`),
        });
      }
    });
  });
});
