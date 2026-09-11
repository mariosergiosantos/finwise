jest.mock('../config/env', () => ({ env: { INTERNAL_JWT_SECRET: 'internal-jwt-secret-for-unit-tests-0123456789' } }));

import { createHmac } from 'node:crypto';
import { verifyServiceToken } from './verify-service-token';

const SECRET = 'internal-jwt-secret-for-unit-tests-0123456789';

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

function makeToken(payload: Record<string, unknown>, secret = SECRET): string {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function validToken(overrides: Record<string, unknown> = {}): string {
  const now = Math.floor(Date.now() / 1000);
  return makeToken({ iss: 'core-finance-service', aud: 'auth-service', iat: now, exp: now + 90, ...overrides });
}

function makeRequest(token?: string | string[]) {
  return {
    headers: token !== undefined ? { 'x-service-token': token } : {},
    method: 'GET',
    url: '/internal/users/1',
    log: { warn: jest.fn() },
  } as any;
}

describe('verifyServiceToken', () => {
  it('aceita JWT interno valido e anota request.internalCaller com o iss', async () => {
    const request = makeRequest(validToken());
    const reply: any = { status: jest.fn(() => ({ send: jest.fn() })) };

    await expect(verifyServiceToken(request, reply)).resolves.toBeUndefined();
    expect(reply.status).not.toHaveBeenCalled();
    expect(request.internalCaller).toBe('core-finance-service');
  });

  it('aceita token valido em array de header', async () => {
    const request = makeRequest([validToken()]);
    const reply: any = { status: jest.fn(() => ({ send: jest.fn() })) };

    await verifyServiceToken(request, reply);

    expect(reply.status).not.toHaveBeenCalled();
  });

  it('retorna 401 quando o token esta ausente ou invalido', async () => {
    const send = jest.fn();
    const status = jest.fn(() => ({ send }));
    const request = makeRequest('wrong-token');
    const reply: any = { status };

    await verifyServiceToken(request, reply);

    expect(status).toHaveBeenCalledWith(401);
    expect(send).toHaveBeenCalledWith({ message: 'Unauthorized service request.' });
  });

  it('rejeita com 401 quando o aud nao e este servico', async () => {
    const send = jest.fn();
    const status = jest.fn(() => ({ send }));
    const request = makeRequest(validToken({ aud: 'billing-service' }));
    const reply: any = { status };

    await verifyServiceToken(request, reply);

    expect(status).toHaveBeenCalledWith(401);
  });

  it('rejeita com 401 quando o token esta expirado', async () => {
    const send = jest.fn();
    const status = jest.fn(() => ({ send }));
    const expired = Math.floor(Date.now() / 1000) - 10;
    const request = makeRequest(validToken({ exp: expired }));
    const reply: any = { status };

    await verifyServiceToken(request, reply);

    expect(status).toHaveBeenCalledWith(401);
  });

  it('rejeita com 401 quando a assinatura foi adulterada', async () => {
    const send = jest.fn();
    const status = jest.fn(() => ({ send }));
    const tampered = validToken().slice(0, -4) + 'aaaa';
    const request = makeRequest(tampered);
    const reply: any = { status };

    await verifyServiceToken(request, reply);

    expect(status).toHaveBeenCalledWith(401);
  });
});
