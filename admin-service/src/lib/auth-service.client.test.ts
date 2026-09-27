jest.mock('../config/env', () => ({
  env: { AUTH_SERVICE_URL: 'http://auth.test' },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { resolveUserIdFromEmail } from './auth-service.client';

beforeEach(() => {
  global.fetch = jest.fn();
});

function mockFetch(value: any) {
  (global.fetch as jest.Mock).mockResolvedValue(value);
}

describe('resolveUserIdFromEmail', () => {
  it('monta a URL com o e-mail como querystring e o header de service token', async () => {
    mockFetch({ status: 200, ok: true, json: async () => ({ id: 'user-1', email: 'a@b.com', deletedAt: null }) });

    await resolveUserIdFromEmail('a@b.com');

    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toBe('http://auth.test/internal/users/by-email?email=a%40b.com');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
  });

  it('retorna null quando o auth-service responde 404 (usuario nao encontrado)', async () => {
    mockFetch({ status: 404, ok: false, json: async () => ({}) });
    await expect(resolveUserIdFromEmail('missing@b.com')).resolves.toBeNull();
  });

  it('lanca erro quando o auth-service responde erro diferente de 404', async () => {
    mockFetch({ status: 500, ok: false, json: async () => ({}) });
    await expect(resolveUserIdFromEmail('a@b.com')).rejects.toThrow('Auth service lookup failed: 500');
  });

  it('retorna null quando o usuario esta soft-deletado (deletedAt preenchido)', async () => {
    mockFetch({ status: 200, ok: true, json: async () => ({ id: 'user-1', email: 'a@b.com', deletedAt: '2026-01-01T00:00:00.000Z' }) });
    await expect(resolveUserIdFromEmail('a@b.com')).resolves.toBeNull();
  });

  it('retorna o id quando o usuario existe e nao esta soft-deletado', async () => {
    mockFetch({ status: 200, ok: true, json: async () => ({ id: 'user-1', email: 'a@b.com', deletedAt: null }) });
    await expect(resolveUserIdFromEmail('a@b.com')).resolves.toBe('user-1');
  });
});
