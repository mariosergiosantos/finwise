jest.mock('./redis', () => ({
  redis: { incr: jest.fn(), expire: jest.fn(), set: jest.fn(), ttl: jest.fn(), del: jest.fn() },
}));

import { redis } from './redis';
import {
  isLoginLocked,
  registerLoginFailure,
  clearLoginFailures,
  loginFailKey,
  loginLockKey,
  LOGIN_LOCKOUT_THRESHOLD,
  LOGIN_LOCKOUT_WINDOW_SECONDS,
  LOGIN_LOCKOUT_BASE_SECONDS,
} from './login-lockout';

beforeEach(() => jest.clearAllMocks());

describe('registerLoginFailure', () => {
  it('incrementa o contador e define TTL da janela na primeira falha', async () => {
    (redis.incr as jest.Mock).mockResolvedValue(1);
    (redis.expire as jest.Mock).mockResolvedValue(1);

    await registerLoginFailure('user@example.com');

    expect(redis.incr).toHaveBeenCalledWith(loginFailKey('user@example.com'));
    expect(redis.expire).toHaveBeenCalledWith(loginFailKey('user@example.com'), LOGIN_LOCKOUT_WINDOW_SECONDS);
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('nao redefine o TTL da janela em falhas subsequentes antes do limite', async () => {
    (redis.incr as jest.Mock).mockResolvedValue(2);

    await registerLoginFailure('user@example.com');

    expect(redis.expire).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('trava a conta ao atingir o limite de falhas, com a duracao base', async () => {
    (redis.incr as jest.Mock).mockResolvedValue(LOGIN_LOCKOUT_THRESHOLD);
    (redis.set as jest.Mock).mockResolvedValue('OK');

    await registerLoginFailure('user@example.com');

    expect(redis.set).toHaveBeenCalledWith(
      loginLockKey('user@example.com'),
      '1',
      'EX',
      LOGIN_LOCKOUT_BASE_SECONDS,
    );
  });

  it('dobra a duracao da trava a cada novo bloco de falhas (progressivo)', async () => {
    (redis.incr as jest.Mock).mockResolvedValue(LOGIN_LOCKOUT_THRESHOLD * 2);
    (redis.set as jest.Mock).mockResolvedValue('OK');

    await registerLoginFailure('user@example.com');

    expect(redis.set).toHaveBeenCalledWith(
      loginLockKey('user@example.com'),
      '1',
      'EX',
      LOGIN_LOCKOUT_BASE_SECONDS * 2,
    );
  });

  it('nao lanca quando o Redis esta indisponivel (fail-open)', async () => {
    (redis.incr as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(registerLoginFailure('user@example.com')).resolves.toBeUndefined();
  });
});

describe('isLoginLocked', () => {
  it('retorna os segundos restantes quando a conta esta travada', async () => {
    (redis.ttl as jest.Mock).mockResolvedValue(42);
    await expect(isLoginLocked('user@example.com')).resolves.toBe(42);
  });

  it('retorna null quando a conta nao esta travada', async () => {
    (redis.ttl as jest.Mock).mockResolvedValue(-2);
    await expect(isLoginLocked('user@example.com')).resolves.toBeNull();
  });

  it('falha aberto (retorna null) quando o Redis esta indisponivel', async () => {
    (redis.ttl as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(isLoginLocked('user@example.com')).resolves.toBeNull();
  });
});

describe('clearLoginFailures', () => {
  it('remove o contador e a trava apos login bem-sucedido', async () => {
    (redis.del as jest.Mock).mockResolvedValue(1);
    await clearLoginFailures('user@example.com');
    expect(redis.del).toHaveBeenCalledWith(loginFailKey('user@example.com'), loginLockKey('user@example.com'));
  });

  it('nao lanca quando o Redis esta indisponivel', async () => {
    (redis.del as jest.Mock).mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(clearLoginFailures('user@example.com')).resolves.toBeUndefined();
  });
});

describe('normalizacao de e-mail', () => {
  it('usa a mesma chave para e-mails com caixa diferente', () => {
    expect(loginFailKey('User@Example.com')).toBe(loginFailKey('user@example.com'));
    expect(loginLockKey('User@Example.com')).toBe(loginLockKey('user@example.com'));
  });
});
