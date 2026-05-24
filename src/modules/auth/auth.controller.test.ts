import { AuthController } from './auth.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

jest.mock('./auth.service', () => ({
  authService: {
    registerUser: jest.fn(),
    loginUser: jest.fn(),
    refreshTokens: jest.fn(),
    revokeRefreshToken: jest.fn(),
    getMe: jest.fn(),
    updateProfile: jest.fn(),
    changePassword: jest.fn(),
    updateCurrentPlan: jest.fn(),
    uploadAvatar: jest.fn(),
  },
}));

import { authService } from './auth.service';

describe('AuthController', () => {
  let req: any;
  let rep: any;

  beforeEach(() => {
    jest.clearAllMocks();
    req = createMockRequest();
    rep = createMockReply();
    req.user = { sub: 'user-uuid' };
  });

  // ─── register ───────────────────────────────────────────────────────────────

  describe('register', () => {
    it('retorna 201 com token e refreshToken quando registro é bem-sucedido', async () => {
      req.body = {
        email: 'test@example.com',
        password: 'password123',
        currency: 'BRL',
        termsAcceptedAt: '2026-05-14T00:00:00Z',
        termsVersion: 'v1',
      };

      (authService.registerUser as jest.Mock).mockResolvedValue({
        userId: 'user-123',
        email: 'test@example.com',
        refreshToken: 'opaque-refresh-token',
      });

      await AuthController.register(req, rep);

      expect(authService.registerUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'test@example.com' }),
      );
      expect(rep.jwtSign).toHaveBeenCalledWith({ sub: 'user-123', email: 'test@example.com' });
      expect(rep.status).toHaveBeenCalledWith(201);
      expect(rep.send).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          token: 'mocked-jwt-token',
          refreshToken: 'opaque-refresh-token',
        }),
      );
    });

    it('retorna 400 quando authService retorna { alreadyExists: true }', async () => {
      req.body = {
        email: 'existing@example.com',
        password: 'password123',
        termsAcceptedAt: '2026-05-14T00:00:00Z',
      };

      (authService.registerUser as jest.Mock).mockResolvedValue({ alreadyExists: true });

      await AuthController.register(req, rep);

      expect(rep.status).toHaveBeenCalledWith(400);
      expect(rep.send).toHaveBeenCalledWith({ message: 'User already exists.' });
    });

    it('lança erro de validação Zod quando termsAcceptedAt está ausente', async () => {
      req.body = { email: 'test@example.com', password: 'password123' };

      await expect(AuthController.register(req, rep)).rejects.toThrow();
    });
  });

  // ─── login ──────────────────────────────────────────────────────────────────

  describe('login', () => {
    it('retorna 200 com token e refreshToken quando login é bem-sucedido', async () => {
      req.body = { email: 'test@example.com', password: 'password123' };

      (authService.loginUser as jest.Mock).mockResolvedValue({
        userId: 'user-123',
        email: 'test@example.com',
        refreshToken: 'opaque-refresh-token',
      });

      await AuthController.login(req, rep);

      expect(rep.jwtSign).toHaveBeenCalledWith({ sub: 'user-123', email: 'test@example.com' });
      expect(rep.status).toHaveBeenCalledWith(200);
      expect(rep.send).toHaveBeenCalledWith({
        token: 'mocked-jwt-token',
        refreshToken: 'opaque-refresh-token',
      });
    });

    it('retorna 400 quando authService retorna { invalidCredentials: true }', async () => {
      req.body = { email: 'ghost@example.com', password: 'wrong' };

      (authService.loginUser as jest.Mock).mockResolvedValue({ invalidCredentials: true });

      await AuthController.login(req, rep);

      expect(rep.status).toHaveBeenCalledWith(400);
      expect(rep.send).toHaveBeenCalledWith({ message: 'Invalid credentials.' });
    });

    it('retorna 400 quando authService retorna { accountDeleted: true }', async () => {
      req.body = { email: 'deleted@example.com', password: 'password123' };

      (authService.loginUser as jest.Mock).mockResolvedValue({ accountDeleted: true });

      await AuthController.login(req, rep);

      expect(rep.status).toHaveBeenCalledWith(400);
      expect(rep.send).toHaveBeenCalledWith({ message: 'Invalid credentials.' });
    });
  });

  // ─── refresh ─────────────────────────────────────────────────────────────────

  describe('refresh', () => {
    it('retorna 200 com novo par de tokens quando refresh é bem-sucedido', async () => {
      req.body = { refreshToken: 'old-refresh-token' };

      (authService.refreshTokens as jest.Mock).mockResolvedValue({
        userId: 'user-123',
        email: 'test@example.com',
        newRefreshToken: 'new-refresh-token',
      });

      await AuthController.refresh(req, rep);

      expect(rep.jwtSign).toHaveBeenCalledWith({ sub: 'user-123', email: 'test@example.com' });
      expect(rep.status).toHaveBeenCalledWith(200);
      expect(rep.send).toHaveBeenCalledWith({
        token: 'mocked-jwt-token',
        refreshToken: 'new-refresh-token',
      });
    });

    it('retornado refreshToken é diferente do consumido (rotação)', async () => {
      req.body = { refreshToken: 'old-refresh-token' };

      (authService.refreshTokens as jest.Mock).mockResolvedValue({
        userId: 'user-123',
        email: 'test@example.com',
        newRefreshToken: 'brand-new-refresh-token',
      });

      await AuthController.refresh(req, rep);

      const sentPayload = (rep.send as jest.Mock).mock.calls[0][0];
      expect(sentPayload.refreshToken).toBe('brand-new-refresh-token');
      expect(sentPayload.refreshToken).not.toBe('old-refresh-token');
    });

    it('retorna 401 quando authService retorna { invalidToken: true }', async () => {
      req.body = { refreshToken: 'expired-token' };

      (authService.refreshTokens as jest.Mock).mockResolvedValue({ invalidToken: true });

      await AuthController.refresh(req, rep);

      expect(rep.status).toHaveBeenCalledWith(401);
      expect(rep.send).toHaveBeenCalledWith({ message: 'Invalid or expired refresh token.' });
    });

    it('retorna 401 quando authService retorna { userNotFound: true }', async () => {
      req.body = { refreshToken: 'orphan-token' };

      (authService.refreshTokens as jest.Mock).mockResolvedValue({ userNotFound: true });

      await AuthController.refresh(req, rep);

      expect(rep.status).toHaveBeenCalledWith(401);
      expect(rep.send).toHaveBeenCalledWith({ message: 'User not found.' });
    });
  });

  // ─── logout ──────────────────────────────────────────────────────────────────

  describe('logout', () => {
    it('retorna 204 quando revokeRefreshToken é chamado com sucesso', async () => {
      req.body = { refreshToken: 'some-refresh-token' };

      (authService.revokeRefreshToken as jest.Mock).mockResolvedValue(undefined);

      await AuthController.logout(req, rep);

      expect(authService.revokeRefreshToken).toHaveBeenCalledWith('some-refresh-token');
      expect(rep.status).toHaveBeenCalledWith(204);
      expect(rep.send).toHaveBeenCalled();
    });
  });

  // ─── me ──────────────────────────────────────────────────────────────────────

  describe('me', () => {
    it('retorna 200 com userResponse quando getMe retorna objeto', async () => {
      req.user = { sub: 'user-uuid' };

      const userResponse = {
        id: 'user-uuid',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'Test User' },
        currentPlan: { planType: 'FREE' },
      };

      (authService.getMe as jest.Mock).mockResolvedValue(userResponse);

      await AuthController.me(req, rep);

      expect(authService.getMe).toHaveBeenCalledWith('user-uuid');
      expect(rep.send).toHaveBeenCalledWith(userResponse);
    });

    it('retorna 404 quando getMe retorna null', async () => {
      req.user = { sub: 'ghost-id' };

      (authService.getMe as jest.Mock).mockResolvedValue(null);

      await AuthController.me(req, rep);

      expect(rep.status).toHaveBeenCalledWith(404);
      expect(rep.send).toHaveBeenCalledWith({ message: 'User not found.' });
    });
  });

  // ─── updateMe ────────────────────────────────────────────────────────────────

  describe('updateMe', () => {
    it('retorna 200 com user atualizado quando updateProfile é bem-sucedido', async () => {
      req.user = { sub: 'user-uuid' };
      req.body = { displayName: 'Novo Nome' };

      const updatedUser = {
        id: 'user-uuid',
        email: 'test@example.com',
        createdAt: new Date(),
        profile: { displayName: 'Novo Nome' },
      };

      (authService.updateProfile as jest.Mock).mockResolvedValue(updatedUser);

      await AuthController.updateMe(req, rep);

      expect(authService.updateProfile).toHaveBeenCalledWith('user-uuid', 'Novo Nome');
      expect(rep.send).toHaveBeenCalledWith(updatedUser);
    });
  });

  // ─── changePassword ───────────────────────────────────────────────────────────

  describe('changePassword', () => {
    it('retorna 204 quando changePassword retorna { ok: true }', async () => {
      req.user = { sub: 'user-uuid' };
      req.body = { currentPassword: 'old-pass', newPassword: 'new-pass123' };

      (authService.changePassword as jest.Mock).mockResolvedValue({ ok: true });

      await AuthController.changePassword(req, rep);

      expect(authService.changePassword).toHaveBeenCalledWith('user-uuid', 'old-pass', 'new-pass123');
      expect(rep.status).toHaveBeenCalledWith(204);
      expect(rep.send).toHaveBeenCalled();
    });

    it('retorna 404 quando changePassword retorna { notFound: true }', async () => {
      req.user = { sub: 'ghost-id' };
      req.body = { currentPassword: 'pass', newPassword: 'newpass123' };

      (authService.changePassword as jest.Mock).mockResolvedValue({ notFound: true });

      await AuthController.changePassword(req, rep);

      expect(rep.status).toHaveBeenCalledWith(404);
      expect(rep.send).toHaveBeenCalledWith({ message: 'User not found.' });
    });

    it('retorna 400 quando changePassword retorna { wrongPassword: true }', async () => {
      req.user = { sub: 'user-uuid' };
      req.body = { currentPassword: 'wrong-pass', newPassword: 'newpass123' };

      (authService.changePassword as jest.Mock).mockResolvedValue({ wrongPassword: true });

      await AuthController.changePassword(req, rep);

      expect(rep.status).toHaveBeenCalledWith(400);
      expect(rep.send).toHaveBeenCalledWith({ message: 'Senha atual incorreta.' });
    });
  });

  // ─── updateCurrentPlan ───────────────────────────────────────────────────────

  describe('updateCurrentPlan', () => {
    it('retorna 200 com userResponse quando updateCurrentPlan é bem-sucedido', async () => {
      req.user = { sub: 'user-uuid' };
      req.body = { planType: 'PRO' };

      const userResponse = {
        id: 'user-uuid',
        email: 'test@example.com',
        currentPlan: { planType: 'PRO' },
      };

      (authService.updateCurrentPlan as jest.Mock).mockResolvedValue({ userResponse });

      await AuthController.updateCurrentPlan(req, rep);

      expect(authService.updateCurrentPlan).toHaveBeenCalledWith('user-uuid', 'PRO');
      expect(rep.send).toHaveBeenCalledWith(userResponse);
    });

    it('retorna 404 quando updateCurrentPlan retorna { planNotFound: true }', async () => {
      req.user = { sub: 'user-uuid' };
      req.body = { planType: 'PRO' };

      (authService.updateCurrentPlan as jest.Mock).mockResolvedValue({ planNotFound: true });

      await AuthController.updateCurrentPlan(req, rep);

      expect(rep.status).toHaveBeenCalledWith(404);
      expect(rep.send).toHaveBeenCalledWith({ message: 'Plano não encontrado.' });
    });

    it('retorna 404 quando updateCurrentPlan retorna { userNotFound: true }', async () => {
      req.user = { sub: 'user-uuid' };
      req.body = { planType: 'PRO' };

      (authService.updateCurrentPlan as jest.Mock).mockResolvedValue({ userNotFound: true });

      await AuthController.updateCurrentPlan(req, rep);

      expect(rep.status).toHaveBeenCalledWith(404);
      expect(rep.send).toHaveBeenCalledWith({ message: 'User not found.' });
    });
  });

  // ─── uploadAvatar ─────────────────────────────────────────────────────────────

  describe('uploadAvatar', () => {
    it('retorna 400 quando request.file() retorna null', async () => {
      req.user = { sub: 'user-uuid' };
      req.file = jest.fn().mockResolvedValue(null);

      await AuthController.uploadAvatar(req, rep);

      expect(rep.status).toHaveBeenCalledWith(400);
      expect(rep.send).toHaveBeenCalledWith({ message: 'Nenhum arquivo enviado.' });
      expect(authService.uploadAvatar).not.toHaveBeenCalled();
    });

    it('retorna 400 quando uploadAvatar retorna { invalidType: true }', async () => {
      req.user = { sub: 'user-uuid' };
      req.file = jest.fn().mockResolvedValue({
        mimetype: 'application/pdf',
        toBuffer: jest.fn().mockResolvedValue(Buffer.alloc(512)),
      });

      (authService.uploadAvatar as jest.Mock).mockResolvedValue({ invalidType: true });

      await AuthController.uploadAvatar(req, rep);

      expect(rep.status).toHaveBeenCalledWith(400);
      expect(rep.send).toHaveBeenCalledWith({
        message: 'Tipo de arquivo não suportado. Use JPEG, PNG, GIF ou WebP.',
      });
    });

    it('retorna 400 quando uploadAvatar retorna { tooLarge: true }', async () => {
      req.user = { sub: 'user-uuid' };
      req.file = jest.fn().mockResolvedValue({
        mimetype: 'image/png',
        toBuffer: jest.fn().mockResolvedValue(Buffer.alloc(3 * 1024 * 1024)),
      });

      (authService.uploadAvatar as jest.Mock).mockResolvedValue({ tooLarge: true });

      await AuthController.uploadAvatar(req, rep);

      expect(rep.status).toHaveBeenCalledWith(400);
      expect(rep.send).toHaveBeenCalledWith({ message: 'Arquivo muito grande. Máximo 2 MB.' });
    });

    it('retorna 200 com avatarUrl quando uploadAvatar é bem-sucedido', async () => {
      req.user = { sub: 'user-uuid' };
      req.file = jest.fn().mockResolvedValue({
        mimetype: 'image/jpeg',
        toBuffer: jest.fn().mockResolvedValue(Buffer.alloc(1024)),
      });

      (authService.uploadAvatar as jest.Mock).mockResolvedValue({
        avatarUrl: 'data:image/jpeg;base64,abc123',
      });

      await AuthController.uploadAvatar(req, rep);

      expect(authService.uploadAvatar).toHaveBeenCalledWith('user-uuid', 'image/jpeg', expect.any(Buffer));
      expect(rep.send).toHaveBeenCalledWith({ avatarUrl: 'data:image/jpeg;base64,abc123' });
    });
  });
});
