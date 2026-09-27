import { generateKeyPairSync } from 'node:crypto';

const { privateKey: mockOwnPrivateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { format: 'jwk' },
  privateKeyEncoding: { format: 'jwk' },
});
const { publicKey: mockCallerPublicKey, privateKey: mockCallerPrivateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { format: 'jwk' },
  privateKeyEncoding: { format: 'jwk' },
});
const { privateKey: mockForgedPrivateKey } = generateKeyPairSync('ed25519', {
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
const forgedPrivateKey = createPrivateKey({ key: mockForgedPrivateKey, format: 'jwk' });

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

function makeToken(payload: Record<string, unknown>, key = callerPrivateKey): string {
  const header = base64url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  const signature = sign(null, Buffer.from(`${header}.${body}`), key).toString('base64url');
  return `${header}.${body}.${signature}`;
}

function validToken(overrides: Record<string, unknown> = {}, key = callerPrivateKey): string {
  return makeToken(
    { iss: 'core-finance-service', aud: 'notification-service', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 90, ...overrides },
    key,
  );
}

function makeReply() {
  return { status: jest.fn().mockReturnThis(), send: jest.fn() };
}

function makeRequest(token?: string | string[]) {
  return {
    headers: token !== undefined ? { 'x-service-token': token } : {},
    method: 'POST',
    url: '/internal/notifications',
    log: { warn: jest.fn() },
  } as any;
}

describe('verifyServiceToken', () => {
  it('aceita JWT interno valido e anota request.internalCaller com o iss', async () => {
    const request = makeRequest(validToken());
    const reply = makeReply();

    await verifyServiceToken(request, reply as any);

    expect(reply.status).not.toHaveBeenCalled();
    expect(request.internalCaller).toBe('core-finance-service');
  });

  it('aceita token valido em array de header', async () => {
    const request = makeRequest([validToken()]);
    const reply = makeReply();

    await verifyServiceToken(request, reply as any);

    expect(reply.status).not.toHaveBeenCalled();
  });

  it('rejeita com 401 quando o header esta ausente', async () => {
    const request = makeRequest();
    const reply = makeReply();

    await verifyServiceToken(request, reply as any);

    expect(request.log.warn).toHaveBeenCalled();
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Unauthorized service request.' });
  });

  it('rejeita com 401 quando o iss nao tem chave publica confiavel (achado I5)', async () => {
    const request = makeRequest(validToken({ iss: 'servico-desconhecido' }));
    const reply = makeReply();

    await verifyServiceToken(request, reply as any);

    expect(reply.status).toHaveBeenCalledWith(401);
  });

  it('rejeita com 401 quando o aud nao e este servico', async () => {
    const request = makeRequest(validToken({ aud: 'billing-service' }));
    const reply = makeReply();

    await verifyServiceToken(request, reply as any);

    expect(reply.status).toHaveBeenCalledWith(401);
  });

  it('rejeita com 401 quando o token esta expirado', async () => {
    const expired = Math.floor(Date.now() / 1000) - 10;
    const request = makeRequest(validToken({ exp: expired }));
    const reply = makeReply();

    await verifyServiceToken(request, reply as any);

    expect(reply.status).toHaveBeenCalledWith(401);
  });

  it('rejeita com 401 quando a assinatura foi adulterada', async () => {
    const tampered = validToken().slice(0, -4) + 'aaaa';
    const request = makeRequest(tampered);
    const reply = makeReply();

    await verifyServiceToken(request, reply as any);

    expect(reply.status).toHaveBeenCalledWith(401);
  });

  it('rejeita com 401 quando o token e assinado com outra chave (forjando o iss, achado I5)', async () => {
    // Reivindica iss:'core-finance-service' (que TEM chave publica confiavel), mas
    // assina com uma chave privada diferente daquela — exatamente o cenario que o
    // HMAC compartilhado nao impedia e a chave por servico fecha.
    const wrongKeyToken = validToken({}, forgedPrivateKey);
    const request = makeRequest(wrongKeyToken);
    const reply = makeReply();

    await verifyServiceToken(request, reply as any);

    expect(reply.status).toHaveBeenCalledWith(401);
  });

  it('rejeita com 401 quando o token esta malformado', async () => {
    const request = makeRequest('nao-e-um-jwt');
    const reply = makeReply();

    await verifyServiceToken(request, reply as any);

    expect(request.log.warn).toHaveBeenCalled();
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Unauthorized service request.' });
  });
});
