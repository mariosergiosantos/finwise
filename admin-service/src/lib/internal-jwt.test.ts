import { generateKeyPairSync, verify } from 'node:crypto';

const { publicKey: mockPublicKey, privateKey: mockPrivateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { format: 'jwk' },
  privateKeyEncoding: { format: 'jwk' },
});

jest.mock('../config/env', () => ({
  env: { INTERNAL_JWT_PRIVATE_KEY: JSON.stringify(mockPrivateKey) },
}));

import { createPublicKey } from 'node:crypto';
import { signInternalMessage, signInternalToken } from './internal-jwt';

describe('signInternalToken', () => {
  it('produz um token com 3 partes separadas por ponto', () => {
    const token = signInternalToken('billing-service');
    expect(token.split('.')).toHaveLength(3);
  });

  it('inclui iss (admin-service) e aud (destino) no payload', () => {
    const token = signInternalToken('billing-service');
    const [, body] = token.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));

    expect(payload.iss).toBe('admin-service');
    expect(payload.aud).toBe('billing-service');
    expect(typeof payload.iat).toBe('number');
    expect(typeof payload.exp).toBe('number');
    expect(payload.exp).toBeGreaterThan(payload.iat);
  });

  it('assina com Ed25519 usando INTERNAL_JWT_PRIVATE_KEY (achado I5)', () => {
    const token = signInternalToken('core-finance-service');
    const [header, body, signature] = token.split('.');
    const publicKeyObject = createPublicKey({ key: mockPublicKey, format: 'jwk' });

    const signatureValid = verify(
      null,
      Buffer.from(`${header}.${body}`),
      publicKeyObject,
      Buffer.from(signature, 'base64url'),
    );

    expect(signatureValid).toBe(true);
  });
});

describe('signInternalMessage', () => {
  it('produz uma assinatura destacada verificavel com a chave publica deste servico', () => {
    const signature = signInternalMessage('conteudo da mensagem');
    const publicKey = createPublicKey({ key: mockPublicKey, format: 'jwk' });

    expect(verify(null, Buffer.from('conteudo da mensagem'), publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
    expect(verify(null, Buffer.from('outro conteudo'), publicKey, Buffer.from(signature, 'base64url'))).toBe(false);
  });
});
