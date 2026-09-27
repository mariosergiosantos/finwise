jest.mock('../config/env', () => ({
  env: { AUTH_SERVICE_URL: 'http://auth.test' },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

jest.mock('./logger-instance', () => ({
  getLogContext: jest.fn(() => ({ correlationId: 'corr-1' })),
}));

import { resolveUserIdFromEmail } from './auth-service.client';

beforeEach(() => {
  global.fetch = jest.fn();
});

describe('resolveUserIdFromEmail', () => {
  it('retorna o userId quando o usuário existe e não está deletado', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ id: 'user-1', email: 'a@b.com', deletedAt: null }),
    });
    const result = await resolveUserIdFromEmail('a@b.com');
    expect(result).toBe('user-1');
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toBe('http://auth.test/internal/users/by-email?email=a%40b.com');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
    expect(opts.headers['x-correlation-id']).toBe('corr-1');
  });

  it('retorna null quando o usuário está deletado', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ id: 'user-1', email: 'a@b.com', deletedAt: '2026-01-01T00:00:00.000Z' }),
    });
    expect(await resolveUserIdFromEmail('a@b.com')).toBeNull();
  });

  it('retorna null quando o auth-service responde 404', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ status: 404, ok: false, json: async () => ({}) });
    expect(await resolveUserIdFromEmail('missing@b.com')).toBeNull();
  });

  it('lança erro quando o auth-service responde erro inesperado', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ status: 500, ok: false, json: async () => ({}) });
    await expect(resolveUserIdFromEmail('a@b.com')).rejects.toThrow('Auth service lookup failed: 500');
  });
});
