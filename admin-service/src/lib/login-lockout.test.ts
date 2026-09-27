jest.mock('./redis', () => ({
  redis: { incr: jest.fn(), expire: jest.fn(), set: jest.fn(), ttl: jest.fn(), del: jest.fn() },
}));

import { redis } from './redis';
import {
  isAdminLoginLocked,
  registerAdminLoginFailure,
  clearAdminLoginFailures,
  adminLoginFailKey,
  adminLoginLockKey,
  ADMIN_LOGIN_LOCKOUT_THRESHOLD,
  ADMIN_LOGIN_LOCKOUT_WINDOW_SECONDS,
  ADMIN_LOGIN_LOCKOUT_BASE_SECONDS,
} from './login-lockout';

beforeEach(() => jest.clearAllMocks());

describe('registerAdminLoginFailure', () => {
  it('incrementa o contador e define TTL da janela na primeira falha', async () => {
    (redis.incr as jest.Mock).mockResolvedValue(1);
    (redis.expire as jest.Mock).mockResolvedValue(1);

    await registerAdminLoginFailure('admin@example.com');

    expect(redis.incr).toHaveBeenCalledWith(adminLoginFailKey('admin@example.com'));
    expect(redis.expire).toHaveBeenCalledWith(
      adminLoginFailKey('admin@example.com'),
      ADMIN_LOGIN_LOCKOUT_WINDOW_SECONDS,
    );
  });

  it('trava a conta ao atingir o limite de falhas', async () => {
    (redis.incr as jest.Mock).mockResolvedValue(ADMIN_LOGIN_LOCKOUT_THRESHOLD);
    (redis.set as jest.Mock).mockResolvedValue('OK');

    await registerAdminLoginFailure('admin@example.com');

    expect(redis.set).toHaveBeenCalledWith(
      adminLoginLockKey('admin@example.com'),
      '1',
      'EX',
      ADMIN_LOGIN_LOCKOUT_BASE_SECONDS,
    );
  });

  it('dobra a duracao da trava a cada novo bloco de falhas (progressivo)', async () => {
    (redis.incr as jest.Mock).mockResolvedValue(ADMIN_LOGIN_LOCKOUT_THRESHOLD * 2);
    (redis.set as jest.Mock).mockResolvedValue('OK');

    await registerAdminLoginFailure('admin@example.com');

    expect(redis.set).toHaveBeenCalledWith(
      adminLoginLockKey('admin@example.com'),
      '1',
      'EX',
      ADMIN_LOGIN_LOCKOUT_BASE_SECONDS * 2,
    );
  });

  it('nao lanca quando o Redis esta indisponivel (fail-open)', async () => {
    (redis.incr as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(registerAdminLoginFailure('admin@example.com')).resolves.toBeUndefined();
  });
});

describe('isAdminLoginLocked', () => {
  it('retorna os segundos restantes quando a conta esta travada', async () => {
    (redis.ttl as jest.Mock).mockResolvedValue(42);
    await expect(isAdminLoginLocked('admin@example.com')).resolves.toBe(42);
  });

  it('retorna null quando a conta nao esta travada', async () => {
    (redis.ttl as jest.Mock).mockResolvedValue(-2);
    await expect(isAdminLoginLocked('admin@example.com')).resolves.toBeNull();
  });

  it('falha aberto (retorna null) quando o Redis esta indisponivel', async () => {
    (redis.ttl as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(isAdminLoginLocked('admin@example.com')).resolves.toBeNull();
  });
});

describe('clearAdminLoginFailures', () => {
  it('remove o contador e a trava apos login bem-sucedido', async () => {
    (redis.del as jest.Mock).mockResolvedValue(1);
    await clearAdminLoginFailures('admin@example.com');
    expect(redis.del).toHaveBeenCalledWith(
      adminLoginFailKey('admin@example.com'),
      adminLoginLockKey('admin@example.com'),
    );
  });

  it('nao lanca quando o Redis esta indisponivel', async () => {
    (redis.del as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(clearAdminLoginFailures('admin@example.com')).resolves.toBeUndefined();
  });
});

describe('normalizacao de e-mail', () => {
  it('usa a mesma chave para e-mails com caixa diferente', () => {
    expect(adminLoginFailKey('Admin@Example.com')).toBe(adminLoginFailKey('admin@example.com'));
    expect(adminLoginLockKey('Admin@Example.com')).toBe(adminLoginLockKey('admin@example.com'));
  });

  it('usa um namespace distinto do auth-service (mesmo Redis compartilhado)', () => {
    expect(adminLoginFailKey('admin@example.com')).toBe('admin_login_fail:admin@example.com');
    expect(adminLoginLockKey('admin@example.com')).toBe('admin_login_lock:admin@example.com');
  });
});
