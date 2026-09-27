// Achado 14b do pentest 2026-09-26: nenhuma rota deste servico aplicava rate limit,
// apesar do plugin @fastify/rate-limit ja estar registrado (global: false) em
// src/app.ts. Este teste prova que as rotas de dados (investimentos, financiamentos
// e instituicoes) agora respondem 429 ao exceder o limite configurado.
//
// Mocks: billing-service.client evita chamada HTTP real (feature gate) e
// token-revocation evita depender de um Redis real disponivel no ambiente de
// teste unitario — nenhum dos dois é o que este teste verifica.
jest.mock('./lib/billing-service.client', () => ({
  billingServiceClient: { hasFeatureAccess: jest.fn().mockResolvedValue(false) },
}));
jest.mock('./lib/token-revocation', () => ({
  isUserRevoked: jest.fn().mockResolvedValue(false),
}));

import { app } from './app';
import { DATA_ROUTE_RATE_LIMIT } from './lib/rate-limit-policies';

describe('rate limit nas rotas de dados (achado 14b)', () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  function authHeader(): { authorization: string } {
    const token = app.jwt.sign({ sub: 'rate-limit-test-user' });
    return { authorization: `Bearer ${token}` };
  }

  it('retorna 429 em GET /investments após exceder o limite configurado', async () => {
    const headers = authHeader();

    for (let i = 0; i < DATA_ROUTE_RATE_LIMIT.max; i++) {
      const res = await app.inject({ method: 'GET', url: '/investments', headers });
      expect(res.statusCode).not.toBe(429);
    }

    const blocked = await app.inject({ method: 'GET', url: '/investments', headers });
    expect(blocked.statusCode).toBe(429);
  });

  it('retorna 429 em GET /financings após exceder o limite configurado', async () => {
    const headers = authHeader();

    for (let i = 0; i < DATA_ROUTE_RATE_LIMIT.max; i++) {
      const res = await app.inject({ method: 'GET', url: '/financings', headers });
      expect(res.statusCode).not.toBe(429);
    }

    const blocked = await app.inject({ method: 'GET', url: '/financings', headers });
    expect(blocked.statusCode).toBe(429);
  });

  it('retorna 429 em GET /institutions após exceder o limite configurado', async () => {
    const headers = authHeader();

    for (let i = 0; i < DATA_ROUTE_RATE_LIMIT.max; i++) {
      const res = await app.inject({ method: 'GET', url: '/institutions', headers });
      expect(res.statusCode).not.toBe(429);
    }

    const blocked = await app.inject({ method: 'GET', url: '/institutions', headers });
    expect(blocked.statusCode).toBe(429);
  });
});
