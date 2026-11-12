jest.mock('./admin-auth.service', () => {
  // Ruling P11 (rodada 1 da Fase 5): a trava por conta so deve contar
  // credencial invalida (usuario inexistente/inativo, senha errada) — nao
  // erros de infra depois da autenticacao. O mock espelha a classe real
  // exportada por admin-auth.service.ts para o controller poder discriminar
  // via `instanceof`.
  class InvalidAdminCredentialsError extends Error {
    statusCode = 401;
    constructor(message = 'Credenciais inválidas') {
      super(message);
      this.name = 'InvalidAdminCredentialsError';
    }
  }

  return {
    adminAuthService: {
      login: jest.fn(),
      refresh: jest.fn(),
      logout: jest.fn(),
      getMe: jest.fn(),
      requestPasswordReset: jest.fn(),
      resetPasswordWithCode: jest.fn(),
    },
    InvalidAdminCredentialsError,
  };
});

jest.mock('../../lib/login-lockout', () => ({
  isAdminLoginLocked: jest.fn().mockResolvedValue(null),
  registerAdminLoginFailure: jest.fn().mockResolvedValue(undefined),
  clearAdminLoginFailures: jest.fn().mockResolvedValue(undefined),
}));

// Achado 14a do pentest 2026-09-26: o maxAge do cookie de refresh estava
// hardcoded em 7 dias, dessincronizado do TTL real do refresh token no Redis
// (ADMIN_REFRESH_TOKEN_TTL_DAYS, default 30). Mockamos um valor diferente do
// default e do antigo hardcode para provar que o cookie deriva do env.
jest.mock('../../config/env', () => ({
  env: { ADMIN_REFRESH_TOKEN_TTL_DAYS: 14 },
}));

import { adminAuthService, InvalidAdminCredentialsError } from './admin-auth.service';
import { isAdminLoginLocked, registerAdminLoginFailure, clearAdminLoginFailures } from '../../lib/login-lockout';
import { AdminAuthController } from './admin-auth.controller';

const fakeAdmin = {
  id: 'admin-1',
  email: 'admin@test.com',
  role: 'SUPERADMIN',
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date(),
};

function createReply() {
  return {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    header: jest.fn().mockReturnThis(),
    jwtSign: jest.fn().mockResolvedValue('mock-admin-jwt'),
    setCookie: jest.fn().mockReturnThis(),
    clearCookie: jest.fn().mockReturnThis(),
  };
}

function createRequest(overrides: Record<string, unknown> = {}) {
  return {
    body: {},
    cookies: {},
    ip: '127.0.0.1',
    server: { jwt: { verify: jest.fn() } },
    log: { debug: jest.fn(), info: jest.fn(), warn: jest.fn() },
    ...overrides,
  };
}

beforeEach(() => jest.clearAllMocks());

describe('AdminAuthController.login', () => {
  it('seta cookie admin_refresh_token e retorna accessToken no body', async () => {
    (adminAuthService.login as jest.Mock).mockResolvedValue({
      accessToken: 'mock-admin-jwt',
      refreshToken: 'raw-admin-refresh',
      admin: fakeAdmin,
    });

    const reply = createReply();
    const request = createRequest({ body: { email: 'admin@test.com', password: 'Admin@123' } });

    const controller = new AdminAuthController();
    await controller.login(request as any, reply as any);

    expect(reply.setCookie).toHaveBeenCalledWith(
      'admin_refresh_token',
      'raw-admin-refresh',
      expect.objectContaining({ httpOnly: true, path: '/admin/auth', maxAge: 14 * 24 * 60 * 60 }),
    );
    expect(reply.status).toHaveBeenCalledWith(200);
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).toHaveProperty('accessToken', 'mock-admin-jwt');
    expect(body).not.toHaveProperty('refreshToken');
    expect(body).toHaveProperty('admin');
  });

  it('limpa o contador de falhas apos login bem-sucedido (achado 13)', async () => {
    (adminAuthService.login as jest.Mock).mockResolvedValue({
      accessToken: 'mock-admin-jwt',
      refreshToken: 'raw-admin-refresh',
      admin: fakeAdmin,
    });

    const reply = createReply();
    const request = createRequest({ body: { email: 'Admin@Test.com', password: 'Admin@123' } });

    const controller = new AdminAuthController();
    await controller.login(request as any, reply as any);

    expect(clearAdminLoginFailures).toHaveBeenCalledWith('admin@test.com');
    expect(registerAdminLoginFailure).not.toHaveBeenCalled();
  });

  it('registra a falha por conta e propaga o erro quando as credenciais sao invalidas (achado 13)', async () => {
    const authError = new InvalidAdminCredentialsError();
    (adminAuthService.login as jest.Mock).mockRejectedValue(authError);

    const reply = createReply();
    const request = createRequest({ body: { email: 'Admin@Test.com', password: 'wrong' } });

    const controller = new AdminAuthController();
    await expect(controller.login(request as any, reply as any)).rejects.toBe(authError);

    expect(registerAdminLoginFailure).toHaveBeenCalledWith('admin@test.com');
    expect(clearAdminLoginFailures).not.toHaveBeenCalled();
  });

  it('NAO registra falha por conta quando o erro ocorre apos autenticar (infra), so propaga (Ruling P11)', async () => {
    // Senha certa (autenticacao passou), mas uma etapa depois falha (ex.: Prisma
    // update de lastLoginAt, Redis do refresh token, log de auditoria). Isso nao
    // e credencial invalida e nao deve contar para a trava por conta.
    const infraError = new Error('Falha ao persistir lastLoginAt');
    (adminAuthService.login as jest.Mock).mockRejectedValue(infraError);

    const reply = createReply();
    const request = createRequest({ body: { email: 'Admin@Test.com', password: 'Admin@123' } });

    const controller = new AdminAuthController();
    await expect(controller.login(request as any, reply as any)).rejects.toBe(infraError);

    expect(registerAdminLoginFailure).not.toHaveBeenCalled();
    expect(clearAdminLoginFailures).not.toHaveBeenCalled();
  });

  it('retorna 429 com Retry-After quando a conta esta travada, sem chamar o service (achado 13)', async () => {
    (isAdminLoginLocked as jest.Mock).mockResolvedValueOnce(42);

    const reply = createReply();
    const request = createRequest({ body: { email: 'locked@test.com', password: 'wrong' } });

    const controller = new AdminAuthController();
    await controller.login(request as any, reply as any);

    expect(reply.header).toHaveBeenCalledWith('Retry-After', '42');
    expect(reply.status).toHaveBeenCalledWith(429);
    expect(adminAuthService.login).not.toHaveBeenCalled();
  });
});

describe('AdminAuthController.refresh', () => {
  it('lê admin_refresh_token do cookie e retorna novo accessToken', async () => {
    (adminAuthService.refresh as jest.Mock).mockResolvedValue({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
    });

    const reply = createReply();
    reply.jwtSign = jest.fn().mockResolvedValue('new-access-token');
    const request = createRequest({ cookies: { admin_refresh_token: 'existing-refresh' } });

    const controller = new AdminAuthController();
    await controller.refresh(request as any, reply as any);

    expect(adminAuthService.refresh).toHaveBeenCalledWith(
      'existing-refresh',
      expect.any(Function),
      expect.any(Function),
    );
    expect(reply.setCookie).toHaveBeenCalledWith(
      'admin_refresh_token',
      'new-refresh-token',
      expect.objectContaining({ httpOnly: true, path: '/admin/auth', maxAge: 14 * 24 * 60 * 60 }),
    );
    const body = (reply.send as jest.Mock).mock.calls[0][0];
    expect(body).not.toHaveProperty('refreshToken');
  });

  it('retorna 401 quando cookie admin_refresh_token ausente', async () => {
    const reply = createReply();
    const request = createRequest({ cookies: {} });

    const controller = new AdminAuthController();
    await controller.refresh(request as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(adminAuthService.refresh).not.toHaveBeenCalled();
  });
});

describe('AdminAuthController.logout', () => {
  it('revoga token do cookie e apaga o cookie', async () => {
    (adminAuthService.logout as jest.Mock).mockResolvedValue(undefined);

    const reply = createReply();
    const request = createRequest({ cookies: { admin_refresh_token: 'token-to-revoke' } });

    const controller = new AdminAuthController();
    await controller.logout(request as any, reply as any);

    expect(adminAuthService.logout).toHaveBeenCalledWith(
      'token-to-revoke',
      expect.any(Function),
    );
    expect(reply.clearCookie).toHaveBeenCalledWith('admin_refresh_token', expect.objectContaining({ path: '/admin/auth' }));
  });
});

describe('AdminAuthController.forgotPassword', () => {
  const controller = new AdminAuthController();

  it('responde 202 com mensagem generica e tempo para reenvio', async () => {
    (adminAuthService.requestPasswordReset as jest.Mock).mockResolvedValue({ accepted: true, resendAvailableIn: 60 });
    const reply = createReply();

    await controller.forgotPassword(createRequest({ body: { email: 'a@test.com' } }) as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(202);
    expect(reply.send).toHaveBeenCalledWith(expect.objectContaining({ resendAvailableIn: 60 }));
  });

  it('responde 429 com Retry-After no cooldown e no limite por hora', async () => {
    (adminAuthService.requestPasswordReset as jest.Mock)
      .mockResolvedValueOnce({ limited: true, reason: 'cooldown', retryAfter: 20 })
      .mockResolvedValueOnce({ limited: true, reason: 'hourly_limit', retryAfter: 1800 });

    const first = createReply();
    await controller.forgotPassword(createRequest({ body: { email: 'a@test.com' } }) as any, first as any);
    expect(first.header).toHaveBeenCalledWith('Retry-After', '20');
    expect(first.status).toHaveBeenCalledWith(429);
    expect(first.send).toHaveBeenCalledWith(expect.objectContaining({ reason: 'cooldown' }));

    const second = createReply();
    await controller.forgotPassword(createRequest({ body: { email: 'a@test.com' } }) as any, second as any);
    expect(second.send).toHaveBeenCalledWith(expect.objectContaining({
      reason: 'hourly_limit',
      message: expect.stringContaining('5 códigos por hora'),
    }));
  });

  it('responde 503 quando o Redis esta indisponivel', async () => {
    (adminAuthService.requestPasswordReset as jest.Mock).mockResolvedValue({ unavailable: true });
    const reply = createReply();

    await controller.forgotPassword(createRequest({ body: { email: 'a@test.com' } }) as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(503);
  });
});

describe('AdminAuthController.resetPassword', () => {
  const controller = new AdminAuthController();
  const body = { email: 'a@test.com', code: '123456', newPassword: 'NovaSenha1' };

  it('responde 204 e repassa o IP para a auditoria', async () => {
    (adminAuthService.resetPasswordWithCode as jest.Mock).mockResolvedValue({ ok: true });
    const reply = createReply();

    await controller.resetPassword(createRequest({ body }) as any, reply as any);

    expect(adminAuthService.resetPasswordWithCode).toHaveBeenCalledWith('a@test.com', '123456', 'NovaSenha1', '127.0.0.1');
    expect(reply.status).toHaveBeenCalledWith(204);
  });

  it('responde 400 (nunca 401) para codigo invalido', async () => {
    (adminAuthService.resetPasswordWithCode as jest.Mock).mockResolvedValue({ invalidCode: true });
    const reply = createReply();

    await controller.resetPassword(createRequest({ body }) as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(400);
  });

  it('responde 503 quando o Redis esta indisponivel', async () => {
    (adminAuthService.resetPasswordWithCode as jest.Mock).mockResolvedValue({ unavailable: true });
    const reply = createReply();

    await controller.resetPassword(createRequest({ body }) as any, reply as any);

    expect(reply.status).toHaveBeenCalledWith(503);
  });
});
