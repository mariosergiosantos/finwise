jest.mock('../../lib/prisma', () => ({
  prisma: {
    investment: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn() },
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
  prismaMock.investment.findMany.mockResolvedValue([]);
  prismaMock.investment.count.mockResolvedValue(0);
});

const get = (url: string, headers: Record<string, string> = { authorization: `Bearer ${token}` }) =>
  app.inject({ method: 'GET', url, headers });

describe('gate de patrimônio em GET /investments', () => {
  it('responde 402 com a feature wealth_management para quem não tem o plano', async () => {
    hasFeatureAccess.mockResolvedValue(false);

    const res = await get('/investments');

    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({
      message: 'Esta funcionalidade requer um plano superior.',
      featureKey: 'wealth_management',
    });
    expect(hasFeatureAccess).toHaveBeenCalledWith('user-1', 'wealth_management');
  });

  it('deixa passar quem tem o plano', async () => {
    hasFeatureAccess.mockResolvedValue(true);

    expect((await get('/investments')).statusCode).toBe(200);
  });

  it('responde 503 (fail-closed, nunca 402 nem 200) quando o billing não responde', async () => {
    hasFeatureAccess.mockRejectedValue(new Error('Billing service feature lookup failed with status 500'));

    const res = await get('/investments');

    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      message: 'Não foi possível verificar o seu plano agora. Tente novamente em instantes.',
    });
  });

  it('responde 401 sem consultar o billing quando não há token', async () => {
    const res = await get('/investments', {});

    expect(res.statusCode).toBe(401);
    expect(hasFeatureAccess).not.toHaveBeenCalled();
  });
});

describe('GET /investments: filtros de listagem via HTTP', () => {
  beforeEach(() => hasFeatureAccess.mockResolvedValue(true));

  const lastWhere = () => prismaMock.investment.findMany.mock.calls.at(-1)[0].where;

  it('sem query oculta resgatados e escopa pelo usuário', async () => {
    const res = await get('/investments');

    expect(res.statusCode).toBe(200);
    expect(lastWhere()).toMatchObject({ userId: 'user-1', status: { not: 'redeemed' } });
  });

  it('aplica nome, instituição e tipo juntos', async () => {
    const res = await get('/investments?search=tesouro&institution=xp&type=fixed_income');

    expect(res.statusCode).toBe(200);
    expect(lastWhere()).toMatchObject({
      type: 'fixed_income',
      name: { contains: 'tesouro', mode: 'insensitive' },
      institution: { contains: 'xp', mode: 'insensitive' },
    });
  });

  it('responde 400 para tipo inválido', async () => {
    expect((await get('/investments?type=imoveis')).statusCode).toBe(400);
  });
});

describe('visão familiar em GET /investments', () => {
  beforeEach(() => hasFeatureAccess.mockResolvedValue(true));

  it('scope de usuário fora do grupo familiar responde 403', async () => {
    (billingFeatureGateClient.getFamilyMembership as jest.Mock).mockResolvedValue({ memberIds: ['user-1', 'user-2'] });

    const res = await get('/investments?scope=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

    expect(res.statusCode).toBe(403);
    expect(prismaMock.investment.findMany).not.toHaveBeenCalled();
  });

  it('scope family inclui só os itens compartilhados dos outros membros', async () => {
    (billingFeatureGateClient.getFamilyMembership as jest.Mock).mockResolvedValue({ memberIds: ['user-1', 'user-2'] });

    const res = await get('/investments?scope=family');

    expect(res.statusCode).toBe(200);
    expect(prismaMock.investment.findMany.mock.calls.at(-1)[0].where).toMatchObject({
      OR: [{ userId: 'user-1' }, { userId: { in: ['user-2'] }, sharedWithFamily: true }],
    });
  });
});

// Regressao TX-01: PUT so com a descricao voltava um cripto resgatado para renda fixa ativa.
describe('PUT /investments/:id parcial', () => {
  const ID = '33333333-3333-4333-8333-333333333333';
  const redeemed = {
    id: ID, userId: 'user-1', name: 'BTC', type: 'crypto', institution: null, institutionId: null, accountId: null,
    amount: '1000', currentValue: '0', startDate: new Date('2024-01-01'), endDate: null, rate: null, rateType: null,
    status: 'redeemed', description: 'x', source: 'manual', sharedWithFamily: false,
  };

  it('so a descricao nao mexe em tipo nem em status', async () => {
    hasFeatureAccess.mockResolvedValue(true);
    prismaMock.investment.findFirst.mockResolvedValue(redeemed);
    prismaMock.investment.updateMany.mockResolvedValue({ count: 1 });

    const res = await app.inject({
      method: 'PUT', url: `/investments/${ID}`, headers: { authorization: `Bearer ${token}` }, payload: { description: 'x' },
    });

    expect(res.statusCode).toBe(200);
    const { data } = prismaMock.investment.updateMany.mock.calls[0][0];
    expect(data.type).toBeUndefined();
    expect(data.status).toBeUndefined();
    expect(res.json()).toMatchObject({ type: 'crypto', status: 'redeemed' });
  });
});
