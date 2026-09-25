jest.mock('../lib/billing-service.client', () => ({
  billingServiceClient: { hasFeatureAccess: jest.fn(), getFamilyMembership: jest.fn() },
}));

jest.mock('../lib/prisma', () => ({
  prisma: {
    investment: { findMany: jest.fn(), count: jest.fn() },
    financing: { findMany: jest.fn(), count: jest.fn() },
    institution: { findMany: jest.fn() },
  },
}));

import { app } from '../app';
import { billingServiceClient } from '../lib/billing-service.client';
import { prisma } from '../lib/prisma';

const hasFeatureAccess = billingServiceClient.hasFeatureAccess as jest.Mock;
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
  prismaMock.investment.findMany.mockResolvedValue([]);
  prismaMock.investment.count.mockResolvedValue(0);
  prismaMock.financing.findMany.mockResolvedValue([]);
  prismaMock.financing.count.mockResolvedValue(0);
  prismaMock.institution.findMany.mockResolvedValue([]);
});

describe.each(['/investments', '/financings', '/institutions'])('gate de patrimonio em GET %s', (url) => {
  it('responde 402 com a feature wealth_management para quem nao tem o plano', async () => {
    hasFeatureAccess.mockResolvedValue(false);

    const res = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });

    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({
      message: 'Esta funcionalidade requer um plano superior.',
      featureKey: 'wealth_management',
    });
    expect(hasFeatureAccess).toHaveBeenCalledWith('user-1', 'wealth_management');
  });

  it('deixa passar quem tem o plano', async () => {
    hasFeatureAccess.mockResolvedValue(true);

    const res = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });

    expect(res.statusCode).toBe(200);
  });

  it('responde 503 quando o billing nao responde', async () => {
    hasFeatureAccess.mockRejectedValue(new Error('Billing service feature lookup failed with status 500'));

    const res = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });

    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      message: 'Não foi possível verificar o seu plano agora. Tente novamente em instantes.',
    });
  });

  it('responde 401 sem consultar o billing quando nao ha token', async () => {
    const res = await app.inject({ method: 'GET', url });

    expect(res.statusCode).toBe(401);
    expect(hasFeatureAccess).not.toHaveBeenCalled();
  });
});
