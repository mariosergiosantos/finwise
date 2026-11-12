import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';

const { publicKey: mockPublicKey, privateKey: mockPrivateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { format: 'jwk' },
  privateKeyEncoding: { format: 'jwk' },
});

jest.mock('../config/env', () => ({
  env: {
    INTERNAL_JWT_PRIVATE_KEY: JSON.stringify(mockPrivateKey),
    INTERNAL_JWT_PUBLIC_KEYS: JSON.stringify({ 'notification-service': mockPublicKey }),
  },
}));

import { signInternalToken, verifyInternalMessage, verifyInternalToken } from './internal-jwt';

describe('internal-jwt', () => {
  describe('signInternalToken', () => {
    it('produz um token com 3 partes separadas por ponto', () => {
      const token = signInternalToken('auth-service');
      expect(token.split('.')).toHaveLength(3);
    });
  });

  describe('verifyInternalToken', () => {
    it('aceita um token enderecado a este servico e retorna o payload com iss/aud', () => {
      const token = signInternalToken('notification-service');
      const payload = verifyInternalToken(token);

      expect(payload).not.toBeNull();
      expect(payload?.iss).toBe('notification-service');
      expect(payload?.aud).toBe('notification-service');
      expect(typeof payload?.exp).toBe('number');
    });

    it('rejeita quando o aud nao e este servico', () => {
      const token = signInternalToken('billing-service');
      expect(verifyInternalToken(token)).toBeNull();
    });

    it('rejeita token expirado', () => {
      jest.useFakeTimers().setSystemTime(new Date(0));
      const token = signInternalToken('notification-service');
      jest.useRealTimers();

      expect(verifyInternalToken(token)).toBeNull();
    });

    it('rejeita assinatura adulterada', () => {
      const token = signInternalToken('notification-service');
      const tampered = token.slice(0, -4) + 'aaaa';
      expect(verifyInternalToken(tampered)).toBeNull();
    });

    it('rejeita token com numero errado de partes', () => {
      expect(verifyInternalToken('so-uma-parte')).toBeNull();
      expect(verifyInternalToken('duas.partes')).toBeNull();
      expect(verifyInternalToken('quatro.partes.demais.aqui')).toBeNull();
    });

    it('rejeita iss desconhecido, sem chave publica confiavel (achado I5)', () => {
      const header = Buffer.from(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' })).toString('base64url');
      const body = Buffer.from(
        JSON.stringify({ iss: 'servico-desconhecido', aud: 'notification-service', iat: 0, exp: 9999999999 }),
      ).toString('base64url');
      const keyObject = createPrivateKey({ key: mockPrivateKey, format: 'jwk' });
      const signature = sign(null, Buffer.from(`${header}.${body}`), keyObject).toString('base64url');

      expect(verifyInternalToken(`${header}.${body}.${signature}`)).toBeNull();
    });

    it('rejeita corpo que nao decodifica para JSON valido', () => {
      const header = Buffer.from(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' })).toString('base64url');
      const body = Buffer.from('nao-e-json').toString('base64url');
      const keyObject = createPrivateKey({ key: mockPrivateKey, format: 'jwk' });
      const signature = sign(null, Buffer.from(`${header}.${body}`), keyObject).toString('base64url');

      expect(verifyInternalToken(`${header}.${body}.${signature}`)).toBeNull();
    });
  });

  describe('verifyInternalMessage', () => {
    const signature = sign(null, Buffer.from('conteudo'), createPrivateKey({ key: mockPrivateKey, format: 'jwk' }))
      .toString('base64url');

    it('aceita a assinatura do emissor sobre a mensagem exata', () => {
      expect(verifyInternalMessage('notification-service', 'conteudo', signature)).toBe(true);
    });

    it('rejeita mensagem adulterada, emissor desconhecido e assinatura invalida', () => {
      expect(verifyInternalMessage('notification-service', 'outro conteudo', signature)).toBe(false);
      expect(verifyInternalMessage('servico-desconhecido', 'conteudo', signature)).toBe(false);
      expect(verifyInternalMessage('notification-service', 'conteudo', '')).toBe(false);
    });
  });
});
