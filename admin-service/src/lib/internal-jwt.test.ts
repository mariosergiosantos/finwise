jest.mock('../config/env', () => ({ env: { INTERNAL_JWT_SECRET: 'internal-jwt-secret-for-unit-tests-0123456789' } }));

import { signInternalToken } from './internal-jwt';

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

  it('assina com HS256 usando INTERNAL_JWT_SECRET', () => {
    const { createHmac } = require('node:crypto');
    const token = signInternalToken('core-finance-service');
    const [header, body, signature] = token.split('.');
    const expected = createHmac('sha256', 'internal-jwt-secret-for-unit-tests-0123456789')
      .update(`${header}.${body}`)
      .digest('base64url');

    expect(signature).toBe(expected);
  });
});
