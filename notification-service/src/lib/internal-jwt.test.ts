jest.mock('../config/env', () => ({ env: { INTERNAL_JWT_SECRET: 'internal-jwt-secret-for-unit-tests-0123456789' } }));

import { signInternalToken, verifyInternalToken } from './internal-jwt';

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

    it('rejeita corpo que nao decodifica para JSON valido', () => {
      const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const body = Buffer.from('nao-e-json').toString('base64url');
      const { createHmac } = require('node:crypto');
      const signature = createHmac('sha256', 'internal-jwt-secret-for-unit-tests-0123456789')
        .update(`${header}.${body}`)
        .digest('base64url');

      expect(verifyInternalToken(`${header}.${body}.${signature}`)).toBeNull();
    });
  });
});
