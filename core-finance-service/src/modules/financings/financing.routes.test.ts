jest.mock('../../lib/prisma', () => ({
  prisma: {
    financing: { findMany: jest.fn(), count: jest.fn() },
  },
}));

// Sem Redis no teste unitario cada consulta de revogacao esperava as tentativas do ioredis.
jest.mock('../../lib/token-revocation', () => ({
  isUserRevoked: jest.fn().mockResolvedValue(false),
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn(), getFamilyMembership: jest.fn() },
}));

import { app } from '../../app';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { prisma } from '../../lib/prisma';

const hasFeatureAccess = billingFeatureGateClient.hasFeatureAccess as jest.Mock;
const prismaMock = prisma as any;
let token: string;

beforeAll(async () => {
  await app.ready();
  token = app.jwt.sign({ sub: 'user-1' });
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.financing.findMany.mockResolvedValue([]);
  prismaMock.financing.count.mockResolvedValue(0);
});

const get = (url: string, headers: Record<string, string> = { authorization: `Bearer ${token}` }) =>
  app.inject({ method: 'GET', url, headers });

describe('gate de patrimônio em GET /financings', () => {
  it('responde 402 com a feature wealth_management para quem não tem o plano', async () => {
    hasFeatureAccess.mockResolvedValue(false);

    const res = await get('/financings');

    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'wealth_management' });
    expect(hasFeatureAccess).toHaveBeenCalledWith('user-1', 'wealth_management');
  });

  it('deixa passar quem tem o plano e escopa pelo usuário', async () => {
    hasFeatureAccess.mockResolvedValue(true);

    const res = await get('/financings');

    expect(res.statusCode).toBe(200);
    expect(prismaMock.financing.findMany.mock.calls[0][0].where).toMatchObject({ userId: 'user-1' });
  });

  it('responde 503 (fail-closed) quando o billing não responde', async () => {
    hasFeatureAccess.mockRejectedValue(new Error('Billing service feature lookup failed with status 500'));

    const res = await get('/financings');

    expect(res.statusCode).toBe(503);
  });

  it('responde 401 sem consultar o billing quando não há token', async () => {
    const res = await get('/financings', {});

    expect(res.statusCode).toBe(401);
    expect(hasFeatureAccess).not.toHaveBeenCalled();
  });

  it('responde 400 para tipo inválido', async () => {
    hasFeatureAccess.mockResolvedValue(true);

    expect((await get('/financings?type=imoveis')).statusCode).toBe(400);
  });
});
