import bcrypt from 'bcrypt';
import crypto from 'crypto';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    profile: { upsert: jest.fn(), findUnique: jest.fn() },
    refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));
jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn().mockResolvedValue(undefined) },
}));
jest.mock('../../lib/password-reset-code', () => ({
  RESET_CODE_TTL_SECONDS: 1800,
  RESET_RESEND_COOLDOWN_SECONDS: 60,
  reserveResetCodeSend: jest.fn(),
  storeResetCode: jest.fn(),
  consumeResetCode: jest.fn(),
}));

jest.mock('../../lib/email-verification-code', () => ({
  VERIFY_CODE_TTL_SECONDS: 1800,
  VERIFY_RESEND_COOLDOWN_SECONDS: 60,
  reserveVerifyCodeSend: jest.fn().mockResolvedValue({ ok: true }),
  storeVerifyCode: jest.fn().mockResolvedValue({ code: '123456' }),
  consumeVerifyCode: jest.fn(),
}));

jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));
jest.mock('./current-plan', () => ({ getCurrentPlanInfo: jest.fn() }));
jest.mock('../../lib/notify-user', () => ({
  notifyUser: jest.fn().mockResolvedValue(undefined),
}));

import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo } from './current-plan';
import { notifyUser } from '../../lib/notify-user';
import { notificationServiceClient } from '../../lib/notification-service.client';
import { consumeResetCode, reserveResetCodeSend, storeResetCode } from '../../lib/password-reset-code';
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

      expect(notifyUser).toHaveBeenCalledWith(
        'new-user-id',
        expect.objectContaining({
          templateKey: 'welcome',
          idempotencyKey: 'welcome:new-user-id',
        }),
      );
    });

    it('uses the given display name for the profile and the welcome e-mail', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'new-user-id', email: 'user@example.com' });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      await service.registerUser({
        email: 'user@example.com', password: 'password123', displayName: '  Maria Silva ', currency: 'BRL',
        termsAcceptedAt: '2026-05-24T00:00:00Z',
      });

      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ profile: { create: { displayName: 'Maria Silva' } } }) }),
      );
      expect(notifyUser).toHaveBeenCalledWith(
        'new-user-id',
        expect.objectContaining({ templateData: { displayName: 'Maria Silva', email: 'user@example.com' } }),
      );
    });

    it('falls back to the e-mail prefix when no display name is given', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'new-user-id', email: 'user@example.com' });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      await service.registerUser({
        email: 'user@example.com', password: 'password123', displayName: '   ', currency: 'BRL',
        termsAcceptedAt: '2026-05-24T00:00:00Z',
      });

      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ profile: { create: { displayName: 'user' } } }) }),
      );
    });

    it('sends the e-mail confirmation code right after sign-up', async () => {
      (prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'new-user-id', email: 'user@example.com', deletedAt: null, emailVerifiedAt: null, profile: null });
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'new-user-id', email: 'user@example.com' });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      await service.registerUser({
        email: 'user@example.com', password: 'password123', currency: 'BRL', termsAcceptedAt: '2026-05-24T00:00:00Z',
      });

      expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          recipient: 'user@example.com',
          templateKey: 'email-verification-code',
          templateData: expect.objectContaining({ code: '123456', displayName: 'user' }),
        }),
      );
    });

    it('does not fail the sign-up when the confirmation e-mail cannot be sent', async () => {
      (prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'new-user-id', email: 'user@example.com', deletedAt: null, emailVerifiedAt: null, profile: null });
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw');
      (prisma.user.create as jest.Mock).mockResolvedValue({ id: 'new-user-id', email: 'user@example.com' });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});
      (notificationServiceClient.sendTransactionalEmail as jest.Mock).mockRejectedValueOnce(new Error('redis down'));

      const result = await service.registerUser({
        email: 'user@example.com', password: 'password123', currency: 'BRL', termsAcceptedAt: '2026-05-24T00:00:00Z',
      });

      expect(result).toEqual(expect.objectContaining({ userId: 'new-user-id' }));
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

  // AUTH-05 (auditoria QA 2026-11-21): a rotacao era findUnique + update sem
  // condicao, entao duas requisicoes com o mesmo refresh emitiam dois tokens, e
  // um refresh ja rotacionado (roubado) so recebia 401, sem derrubar a familia.
  describe('refreshTokens', () => {
    const TTL_MS = 7 * 24 * 60 * 60 * 1000;
    const future = () => new Date(Date.now() + 3_600_000);
    const storedToken = (over: Record<string, unknown> = {}) => ({
      id: 'rt-1',
      userId: 'user-123',
      tokenHash: 'hash',
      revoked: false,
      replacedById: null,
      expiresAt: future(),
      ...over,
    });
    const successor = (issuedMsAgo: number, over: Record<string, unknown> = {}) => ({
      id: 'rt-2',
      userId: 'user-123',
      revoked: false,
      replacedById: null,
      expiresAt: new Date(Date.now() - issuedMsAgo + TTL_MS),
      ...over,
    });
    const tokenFind = prisma.refreshToken.findUnique as jest.Mock;
    const claim = prisma.refreshToken.updateMany as jest.Mock;

    beforeEach(() => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'user-123', email: 'u@e.com', deletedAt: null });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({ id: 'candidate-id' });
      (prisma.refreshToken.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });
    });

    // mockResolvedValueOnce que sobrar nao pode vazar para os outros describes.
    afterEach(() => {
      tokenFind.mockReset();
      claim.mockReset();
      (prisma.refreshToken.create as jest.Mock).mockReset();
    });

    it('rotates with a conditional claim and links the successor', async () => {
      tokenFind.mockResolvedValue(storedToken());
      claim.mockResolvedValue({ count: 1 });

      const result = await service.refreshTokens('input-token');

      expect(result).toEqual({ userId: 'user-123', email: 'u@e.com', newRefreshToken: expect.any(String) });
      expect(claim).toHaveBeenCalledWith({
        where: { id: 'rt-1', revoked: false },
        data: { revoked: true, replacedById: 'candidate-id' },
      });
      expect(prisma.refreshToken.update).not.toHaveBeenCalled();
      expect(prisma.refreshToken.deleteMany).not.toHaveBeenCalled();
    });

    it('two near-simultaneous refreshes with the same cookie both succeed (other tab)', async () => {
      tokenFind
        .mockResolvedValueOnce(storedToken())
        .mockResolvedValueOnce(storedToken({ revoked: true, replacedById: 'rt-2' }))
        .mockResolvedValueOnce(successor(500));
      claim.mockResolvedValueOnce({ count: 0 });

      const result = await service.refreshTokens('input-token');

      expect(result).toEqual(expect.objectContaining({ newRefreshToken: expect.any(String) }));
      expect(prisma.refreshToken.deleteMany).not.toHaveBeenCalled();
      expect(claim).toHaveBeenCalledTimes(1);
    });

    it('accepts an already rotated token inside the grace window', async () => {
      tokenFind
        .mockResolvedValueOnce(storedToken({ revoked: true, replacedById: 'rt-2' }))
        .mockResolvedValueOnce(successor(2_000));

      const result = await service.refreshTokens('input-token');

      expect(result).toEqual(expect.objectContaining({ userId: 'user-123', newRefreshToken: expect.any(String) }));
      expect(claim).not.toHaveBeenCalled();
    });

    it('reuse of a rotated token outside the grace window revokes every token of the user', async () => {
      tokenFind
        .mockResolvedValueOnce(storedToken({ revoked: true, replacedById: 'rt-2' }))
        .mockResolvedValueOnce(successor(60_000));
      claim.mockResolvedValue({ count: 3 });

      await expect(service.refreshTokens('input-token')).resolves.toEqual({ invalidToken: true });

      expect(claim).toHaveBeenCalledWith({ where: { userId: 'user-123', revoked: false }, data: { revoked: true } });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('reuse when the successor was already revoked (logout, password change) also revokes everything', async () => {
      tokenFind
        .mockResolvedValueOnce(storedToken({ revoked: true, replacedById: 'rt-2' }))
        .mockResolvedValueOnce(successor(1_000, { revoked: true }));
      claim.mockResolvedValue({ count: 0 });

      await expect(service.refreshTokens('input-token')).resolves.toEqual({ invalidToken: true });
      expect(claim).toHaveBeenCalledWith({ where: { userId: 'user-123', revoked: false }, data: { revoked: true } });
    });

    it('a token revoked without rotation (logout, password change) only gets 401', async () => {
      tokenFind.mockResolvedValueOnce(storedToken({ revoked: true, replacedById: null }));

      await expect(service.refreshTokens('input-token')).resolves.toEqual({ invalidToken: true });
      expect(claim).not.toHaveBeenCalled();
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('losing the claim to a reuse drops the candidate and revokes the family', async () => {
      tokenFind
        .mockResolvedValueOnce(storedToken())
        .mockResolvedValueOnce(storedToken({ revoked: true, replacedById: 'rt-2' }))
        .mockResolvedValueOnce(successor(60_000));
      claim.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 2 });

      await expect(service.refreshTokens('input-token')).resolves.toEqual({ invalidToken: true });

      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { id: 'candidate-id' } });
      expect(claim).toHaveBeenLastCalledWith({ where: { userId: 'user-123', revoked: false }, data: { revoked: true } });
    });

    it('losing the claim to a plain revocation drops the candidate and returns 401', async () => {
      tokenFind
        .mockResolvedValueOnce(storedToken())
        .mockResolvedValueOnce(storedToken({ revoked: true, replacedById: null }));
      claim.mockResolvedValueOnce({ count: 0 });

      await expect(service.refreshTokens('input-token')).resolves.toEqual({ invalidToken: true });
      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { id: 'candidate-id' } });
      expect(claim).toHaveBeenCalledTimes(1);
    });

    it('treats a missing successor as reuse', async () => {
      tokenFind
        .mockResolvedValueOnce(storedToken({ revoked: true, replacedById: 'rt-2' }))
        .mockResolvedValueOnce(null);
      claim.mockResolvedValue({ count: 0 });

      await expect(service.refreshTokens('input-token')).resolves.toEqual({ invalidToken: true });
      expect(claim).toHaveBeenCalledWith({ where: { userId: 'user-123', revoked: false }, data: { revoked: true } });
    });

    it('revokes the token and returns userNotFound when the account was deleted', async () => {
      tokenFind.mockResolvedValueOnce(storedToken());
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'user-123', email: 'u@e.com', deletedAt: new Date() });
      claim.mockResolvedValue({ count: 1 });

      await expect(service.refreshTokens('input-token')).resolves.toEqual({ userNotFound: true });
      expect(claim).toHaveBeenCalledWith({ where: { id: 'rt-1', revoked: false }, data: { revoked: true } });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('returns userNotFound in the grace path when the account was deleted', async () => {
      tokenFind
        .mockResolvedValueOnce(storedToken({ revoked: true, replacedById: 'rt-2' }))
        .mockResolvedValueOnce(successor(1_000));
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.refreshTokens('input-token')).resolves.toEqual({ userNotFound: true });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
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

  describe('getMe emailVerified', () => {
    const base = { id: 'user-123', email: 'u@e.com', createdAt: new Date(), profile: null, deletedAt: null };

    it('is false until the e-mail is confirmed and true afterwards', async () => {
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: 'FREE' });

      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({ ...base, emailVerifiedAt: null });
      expect(await service.getMe('user-123')).toEqual(expect.objectContaining({ emailVerified: false }));

      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({ ...base, emailVerifiedAt: new Date() });
      const verified = await service.getMe('user-123');
      expect(verified).toEqual(expect.objectContaining({ emailVerified: true }));
      expect(verified).not.toHaveProperty('emailVerifiedAt');
    });
  });

  describe('changePassword', () => {
    it('updates the password when the current password is valid', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'user@test.com',
        password: 'hashed-old',
        deletedAt: null,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-new');
      (prisma.user.update as jest.Mock).mockReturnValue('update-op');
      (prisma.refreshToken.updateMany as jest.Mock).mockReturnValue('revoke-op');
      (prisma.refreshToken.create as jest.Mock).mockReturnValue('create-op');
      (prisma.$transaction as jest.Mock).mockResolvedValue([]);

      const result = await service.changePassword('user-123', 'old', 'new');

      expect(result).toEqual({ ok: true, refreshToken: expect.any(String) });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        data: { password: 'hashed-new' },
      });
    });

    // AUTH-01: as outras sessoes (outros dispositivos) caem; a de quem trocou
    // segue com um refresh novo, criado na mesma transacao.
    it('revokes every refresh token and issues a new one in the same transaction', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123', email: 'user@test.com', password: 'hashed-old', deletedAt: null,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-new');
      (prisma.user.update as jest.Mock).mockReturnValue('update-op');
      (prisma.refreshToken.updateMany as jest.Mock).mockReturnValue('revoke-op');
      (prisma.refreshToken.create as jest.Mock).mockReturnValue('create-op');
      (prisma.$transaction as jest.Mock).mockResolvedValue([]);

      const result = await service.changePassword('user-123', 'old', 'new');

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-123', revoked: false },
        data: { revoked: true },
      });
      expect(prisma.$transaction).toHaveBeenCalledWith(['update-op', 'revoke-op', 'create-op']);
      const refreshToken = (result as { refreshToken: string }).refreshToken;
      expect(prisma.refreshToken.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-123',
          tokenHash: crypto.createHash('sha256').update(refreshToken).digest('hex'),
          expiresAt: expect.any(Date),
        },
      });
    });

    it('sends the password-changed notice after a successful change', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'maria@test.com',
        password: 'hashed-old',
        deletedAt: null,
      });
      (prisma.profile.findUnique as jest.Mock).mockResolvedValue({ displayName: 'Maria' });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-new');
      (prisma.$transaction as jest.Mock).mockResolvedValue([]);

      await service.changePassword('user-123', 'old', 'new');

      expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(expect.objectContaining({
        recipient: 'maria@test.com',
        templateKey: 'password-changed',
        templateData: expect.objectContaining({ displayName: 'Maria', product: 'FinWise' }),
      }));
    });

    it('does not send the notice when the current password is wrong', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'user-123', password: 'h', deletedAt: null });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.changePassword('user-123', 'bad', 'new')).resolves.toEqual({ wrongPassword: true });
      expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
    });
  });

  describe('requestPasswordReset', () => {
    it('returns the limit without touching the database when sending is limited', async () => {
      (reserveResetCodeSend as jest.Mock).mockResolvedValue({ limited: true, reason: 'hourly_limit', retryAfter: 1200 });

      await expect(service.requestPasswordReset('maria@test.com')).resolves.toEqual({
        limited: true, reason: 'hourly_limit', retryAfter: 1200,
      });
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('returns unavailable when redis fails to reserve the send', async () => {
      (reserveResetCodeSend as jest.Mock).mockResolvedValue({ unavailable: true });

      await expect(service.requestPasswordReset('maria@test.com')).resolves.toEqual({ unavailable: true });
    });

    it('accepts silently for an unknown e-mail without storing a code or sending e-mail', async () => {
      (reserveResetCodeSend as jest.Mock).mockResolvedValue({ ok: true });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.requestPasswordReset('ghost@test.com')).resolves.toEqual({ accepted: true, resendAvailableIn: 60 });
      expect(storeResetCode).not.toHaveBeenCalled();
      expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
    });

    it('accepts silently for a soft-deleted account', async () => {
      (reserveResetCodeSend as jest.Mock).mockResolvedValue({ ok: true });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'x@test.com', deletedAt: new Date() });

      await expect(service.requestPasswordReset('x@test.com')).resolves.toEqual({ accepted: true, resendAvailableIn: 60 });
      expect(storeResetCode).not.toHaveBeenCalled();
    });

    it('stores a code and e-mails it for an active account', async () => {
      (reserveResetCodeSend as jest.Mock).mockResolvedValue({ ok: true });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'u1', email: 'maria@test.com', deletedAt: null, profile: { displayName: 'Maria' },
      });
      (storeResetCode as jest.Mock).mockResolvedValue({ code: '012345' });

      await expect(service.requestPasswordReset(' maria@test.com ')).resolves.toEqual({ accepted: true, resendAvailableIn: 60 });
      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'maria@test.com' }, include: { profile: true } });
      expect(storeResetCode).toHaveBeenCalledWith(' maria@test.com ', 'u1');
      expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(expect.objectContaining({
        recipient: 'maria@test.com',
        templateKey: 'password-reset-code',
        templateData: { displayName: 'Maria', code: '012345', expiresInMinutes: 30, product: 'FinWise' },
      }));
    });

    it('falls back to the e-mail prefix when the profile has no name', async () => {
      (reserveResetCodeSend as jest.Mock).mockResolvedValue({ ok: true });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'joao@test.com', deletedAt: null, profile: null });
      (storeResetCode as jest.Mock).mockResolvedValue({ code: '111111' });

      await service.requestPasswordReset('joao@test.com');

      expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(expect.objectContaining({
        templateData: expect.objectContaining({ displayName: 'joao' }),
      }));
    });

    it('returns unavailable when the code cannot be stored', async () => {
      (reserveResetCodeSend as jest.Mock).mockResolvedValue({ ok: true });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'm@test.com', deletedAt: null, profile: null });
      (storeResetCode as jest.Mock).mockResolvedValue({ unavailable: true });

      await expect(service.requestPasswordReset('m@test.com')).resolves.toEqual({ unavailable: true });
      expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
    });
  });

  describe('resetPasswordWithCode', () => {
    it('returns invalidCode for a wrong or expired code', async () => {
      (consumeResetCode as jest.Mock).mockResolvedValue({ invalid: true });

      await expect(service.resetPasswordWithCode('m@test.com', '000000', 'Nova1234')).resolves.toEqual({ invalidCode: true });
      expect(bcrypt.hash).not.toHaveBeenCalled();
    });

    it('returns unavailable when redis fails', async () => {
      (consumeResetCode as jest.Mock).mockResolvedValue({ unavailable: true });

      await expect(service.resetPasswordWithCode('m@test.com', '000000', 'Nova1234')).resolves.toEqual({ unavailable: true });
    });

    it('returns invalidCode when the account was deleted after the code was issued', async () => {
      (consumeResetCode as jest.Mock).mockResolvedValue({ subjectId: 'u1' });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'm@test.com', deletedAt: new Date() });

      await expect(service.resetPasswordWithCode('m@test.com', '123456', 'Nova1234')).resolves.toEqual({ invalidCode: true });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('updates the password, revokes every refresh token and sends the notice', async () => {
      (consumeResetCode as jest.Mock).mockResolvedValue({ subjectId: 'u1' });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', email: 'm@test.com', deletedAt: null });
      (prisma.profile.findUnique as jest.Mock).mockRejectedValue(new Error('db down'));
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-new');
      (prisma.user.update as jest.Mock).mockReturnValue('update-op');
      (prisma.refreshToken.updateMany as jest.Mock).mockReturnValue('revoke-op');
      (prisma.$transaction as jest.Mock).mockResolvedValue([]);

      await expect(service.resetPasswordWithCode('m@test.com', '123456', 'Nova1234')).resolves.toEqual({ ok: true });

      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { password: 'hashed-new' } });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'u1', revoked: false },
        data: { revoked: true },
      });
      expect(prisma.$transaction).toHaveBeenCalledWith(['update-op', 'revoke-op']);
      expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(expect.objectContaining({
        recipient: 'm@test.com',
        templateKey: 'password-changed',
        templateData: expect.objectContaining({ displayName: 'm' }),
      }));
    });
  });

  describe('uploadAvatar', () => {
    it('persists the avatar for valid images', async () => {
      (prisma.profile.upsert as jest.Mock).mockResolvedValue({});
      const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

      const result = await service.uploadAvatar('user-123', 'image/jpeg', jpegBytes);

      expect(result).toEqual({
        avatarUrl: `data:image/jpeg;base64,${jpegBytes.toString('base64')}`,
      });
    });
  });
});
