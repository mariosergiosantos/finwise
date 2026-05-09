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
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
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
  });

  // ---------------------------------------------------------------------------
  describe('register', () => {
    it('should register a new user and return token + refreshToken', async () => {
      mockRequest.body = { email: 'test@example.com', password: 'password123', currency: 'BRL' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed_password');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'user-123', email: 'test@example.com' });

      await AuthController.register(mockRequest, mockReply);

      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: 'test@example.com',
          password: 'hashed_password',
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
      mockRequest.body = { email: 'existing@example.com', password: 'password123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'existing-user' });

      await AuthController.register(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'User already exists.' });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('should throw when database insertion fails', async () => {
      mockRequest.body = { email: 'test@example.com', password: 'password123' };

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
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await AuthController.login(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Invalid credentials.' });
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
    it('should return the authenticated user data', async () => {
      mockRequest.user = { sub: 'user-123' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'test' },
      });

      await AuthController.me(mockRequest, mockReply);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        select: { id: true, email: true, createdAt: true, profile: true },
      });
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-123', email: 'test@example.com' })
      );
    });

    it('should return 404 when user not found', async () => {
      mockRequest.user = { sub: 'ghost-id' };

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await AuthController.me(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'User not found.' });
    });
  });
});
