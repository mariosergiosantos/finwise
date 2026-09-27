jest.mock('./auth.service', () => ({
  authService: {
    registerUser: jest.fn(),
    loginUser: jest.fn(),
    refreshTokens: jest.fn(),
    revokeRefreshToken: jest.fn(),
    buildAccessTokenClaims: jest.fn(),
  },
}));

jest.mock('../../lib/login-lockout', () => ({
  isLoginLocked: jest.fn().mockResolvedValue(null),
  registerLoginFailure: jest.fn().mockResolvedValue(undefined),
  clearLoginFailures: jest.fn().mockResolvedValue(undefined),
}));

import { authService } from './auth.service';
import { isLoginLocked, registerLoginFailure, clearLoginFailures } from '../../lib/login-lockout';
import { AuthController } from './auth.controller';

function createReply() {
  return {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    header: jest.fn().mockReturnThis(),
    jwtSign: jest.fn().mockResolvedValue('mock-access-token'),
    setCookie: jest.fn().mockReturnThis(),
    clearCookie: jest.fn().mockReturnThis(),
  };
}

function createRequest(overrides: Record<string, unknown> = {}) {
  return {
    body: {},
    cookies: {},
    log: { debug: jest.fn(), info: jest.fn(), warn: jest.fn() },
    ...overrides,
  };
}

beforeEach(() => jest.clearAllMocks());

describe('AuthController.login', () => {
  it('seta cookie refresh_token HttpOnly e retorna token no body', async () => {
    (authService.loginUser as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      email: 'user@test.com',
      refreshToken: 'raw-refresh-token',
    });
    (authService.buildAccessTokenClaims as jest.Mock).mockResolvedValue({
      sub: 'user-1',
      email: 'user@test.com',
      planType: 'FREE',
    });

    const reply = createReply();
    const request = createRequest({ body: { email: 'user@test.com', password: 'pass' } });

    await AuthController.login(request as any, reply as any);

    expect(reply.setCookie).toHaveBeenCalledWith(
      'refresh_token',
      'raw-refresh-token',
      expect.objectContaining({ httpOnly: true, path: '/auth' }),
    );
    expect(reply.status).toHaveBeenCalledWith(200);
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).toHaveProperty('token', 'mock-access-token');
    expect(body).not.toHaveProperty('refreshToken');
  });

  it('retorna 400 para credenciais inválidas', async () => {
    (authService.loginUser as jest.Mock).mockResolvedValue({ invalidCredentials: true });
    const reply = createReply();
    const request = createRequest({ body: { email: 'x@x.com', password: 'wrong' } });

    await AuthController.login(request as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(400);
    expect(reply.setCookie).not.toHaveBeenCalled();
  });

  it('registra a falha por conta quando as credenciais sao invalidas (achado 13)', async () => {
    (authService.loginUser as jest.Mock).mockResolvedValue({ invalidCredentials: true });
    const reply = createReply();
    const request = createRequest({ body: { email: 'X@X.com', password: 'wrong' } });

    await AuthController.login(request as any, reply as any);

    expect(registerLoginFailure).toHaveBeenCalledWith('x@x.com');
    expect(clearLoginFailures).not.toHaveBeenCalled();
  });

  it('limpa o contador de falhas apos login bem-sucedido (achado 13)', async () => {
    (authService.loginUser as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      email: 'user@test.com',
      refreshToken: 'raw-refresh-token',
    });
    (authService.buildAccessTokenClaims as jest.Mock).mockResolvedValue({
      sub: 'user-1',
      email: 'user@test.com',
      planType: 'FREE',
    });
    const reply = createReply();
    const request = createRequest({ body: { email: 'user@test.com', password: 'pass' } });

    await AuthController.login(request as any, reply as any);

    expect(clearLoginFailures).toHaveBeenCalledWith('user@test.com');
    expect(registerLoginFailure).not.toHaveBeenCalled();
  });

  it('retorna 429 com Retry-After quando a conta esta travada, sem consultar o banco (achado 13)', async () => {
    (isLoginLocked as jest.Mock).mockResolvedValueOnce(42);
    const reply = createReply();
    const request = createRequest({ body: { email: 'locked@test.com', password: 'wrong' } });

    await AuthController.login(request as any, reply as any);

    expect(reply.header).toHaveBeenCalledWith('Retry-After', '42');
    expect(reply.status).toHaveBeenCalledWith(429);
    expect(authService.loginUser).not.toHaveBeenCalled();
  });
});

describe('AuthController.register', () => {
  it('seta cookie refresh_token e retorna token no body', async () => {
    (authService.registerUser as jest.Mock).mockResolvedValue({
      userId: 'new-user',
      email: 'new@test.com',
      refreshToken: 'new-refresh-token',
    });
    (authService.buildAccessTokenClaims as jest.Mock).mockResolvedValue({
      sub: 'new-user',
      email: 'new@test.com',
      planType: 'FREE',
    });

    const reply = createReply();
    const request = createRequest({
      body: { email: 'new@test.com', password: 'pass', currency: 'BRL', termsAcceptedAt: '2026-01-01T00:00:00.000Z' },
    });

    await AuthController.register(request as any, reply as any);

    expect(reply.setCookie).toHaveBeenCalledWith(
      'refresh_token',
      'new-refresh-token',
      expect.objectContaining({ httpOnly: true, path: '/auth' }),
    );
    expect(reply.status).toHaveBeenCalledWith(201);
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).not.toHaveProperty('refreshToken');
  });
});

describe('AuthController.refresh', () => {
  it('lê refresh_token do cookie e retorna novo token no body', async () => {
    (authService.refreshTokens as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      email: 'user@test.com',
      newRefreshToken: 'rotated-refresh',
    });
    (authService.buildAccessTokenClaims as jest.Mock).mockResolvedValue({
      sub: 'user-1',
      email: 'user@test.com',
      planType: 'FREE',
    });

    const reply = createReply();
    const request = createRequest({ cookies: { refresh_token: 'existing-refresh' } });

    await AuthController.refresh(request as any, reply as any);

    expect(authService.refreshTokens).toHaveBeenCalledWith('existing-refresh');
    expect(reply.setCookie).toHaveBeenCalledWith(
      'refresh_token',
      'rotated-refresh',
      expect.objectContaining({ httpOnly: true, path: '/auth' }),
    );
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).toHaveProperty('token', 'mock-access-token');
    expect(body).not.toHaveProperty('refreshToken');
  });

  it('retorna 401 quando cookie refresh_token ausente', async () => {
    const reply = createReply();
    const request = createRequest({ cookies: {} });

    await AuthController.refresh(request as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(authService.refreshTokens).not.toHaveBeenCalled();
  });
});

describe('AuthController.logout', () => {
  it('revoga token do cookie e limpa o cookie', async () => {
    (authService.revokeRefreshToken as jest.Mock).mockResolvedValue(undefined);

    const reply = createReply();
    const request = createRequest({ cookies: { refresh_token: 'token-to-revoke' } });

    await AuthController.logout(request as any, reply as any);

    expect(authService.revokeRefreshToken).toHaveBeenCalledWith('token-to-revoke');
    expect(reply.clearCookie).toHaveBeenCalledWith('refresh_token', { path: '/auth' });
    expect(reply.status).toHaveBeenCalledWith(204);
  });

  it('limpa o cookie mesmo sem refresh_token presente', async () => {
    const reply = createReply();
    const request = createRequest({ cookies: {} });

    await AuthController.logout(request as any, reply as any);

    expect(authService.revokeRefreshToken).not.toHaveBeenCalled();
    expect(reply.clearCookie).toHaveBeenCalledWith('refresh_token', { path: '/auth' });
  });
});
