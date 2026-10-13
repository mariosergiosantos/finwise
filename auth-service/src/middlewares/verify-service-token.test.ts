import { generateKeyPairSync } from 'node:crypto';

const { privateKey: mockOwnPrivateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { format: 'jwk' },
  privateKeyEncoding: { format: 'jwk' },
});
const { publicKey: mockCallerPublicKey, privateKey: mockCallerPrivateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { format: 'jwk' },
  privateKeyEncoding: { format: 'jwk' },
});

jest.mock('../config/env', () => ({
  env: {
    INTERNAL_JWT_PRIVATE_KEY: JSON.stringify(mockOwnPrivateKey),
    INTERNAL_JWT_PUBLIC_KEYS: JSON.stringify({ 'core-finance-service': mockCallerPublicKey }),
  },
}));

import { createPrivateKey, sign } from 'node:crypto';
import { verifyServiceToken } from './verify-service-token';

const callerPrivateKey = createPrivateKey({ key: mockCallerPrivateKey, format: 'jwk' });

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

function makeToken(payload: Record<string, unknown>): string {
  const header = base64url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  const signature = sign(null, Buffer.from(`${header}.${body}`), callerPrivateKey).toString('base64url');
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

  it('rejeita com 401 quando o iss nao tem chave publica confiavel (achado I5)', async () => {
    const send = jest.fn();
    const status = jest.fn(() => ({ send }));
    const request = makeRequest(validToken({ iss: 'servico-desconhecido' }));
    const reply: any = { status };

    await verifyServiceToken(request, reply);

    expect(status).toHaveBeenCalledWith(401);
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
