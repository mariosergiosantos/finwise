jest.mock('../../lib/prisma', () => ({
  prisma: {
    investment: { upsert: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn() },
    financing: { upsert: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn() },
  },
}));

import { createPrivateKey, sign } from 'node:crypto';
import fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { prisma } from '../../lib/prisma';
import { signInternalToken, verifyInternalToken } from '../../lib/internal-jwt';
import { internalOpenFinanceRoutes } from './open-finance.routes';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const USER_ID = '11111111-1111-4111-8111-111111111111';
const CONNECTION_ID = '22222222-2222-4222-8222-222222222222';

const investment = {
  externalId: 'inv-1',
  name: 'CDB',
  type: 'fixed_income',
  issuer: 'Banco X',
  amount: 1000,
  currentValue: 2000,
  quantity: 1,
  unitValue: 2000,
  startDate: '2025-01-10',
  endDate: null,
  status: 'active',
  rate: 110,
  rateType: 'posfixado',
};

const financing = {
  externalId: 'loan-1',
  name: 'Veiculo',
  type: 'vehicle',
  totalAmount: 50000,
  outstandingAmount: 25000,
  monthlyPayment: 910,
  cet: 0.29,
  installmentsTotal: 48,
  installmentsPaid: 20,
  startDate: null,
  endDate: '2028-01-15',
  status: 'active',
};

const body = { userId: USER_ID, connectionId: CONNECTION_ID, institution: 'Nubank', investments: [investment], financings: [financing] };

/** Token como o core-finance-service emite; no jest.setup todos usam o mesmo par de chaves. */
function tokenFrom(issuer: string): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'EdDSA', typ: 'JWT' })}.${encode({ iss: issuer, aud: 'wealth-service', iat: now, exp: now + 60 })}`;
  const key = createPrivateKey({ key: JSON.parse(process.env.INTERNAL_JWT_PRIVATE_KEY as string), format: 'jwk' });

  return `${unsigned}.${sign(null, Buffer.from(unsigned), key).toString('base64url')}`;
}

describe('rotas internas de Open Finance', () => {
  let app: FastifyInstance;

  const headers = { 'x-service-token': tokenFrom('core-finance-service') };

  beforeAll(async () => {
    app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(internalOpenFinanceRoutes, { prefix: '/internal/open-finance' });
    await app.ready();
  });

  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  const post = (payload: unknown, requestHeaders: Record<string, string> = headers) =>
    app.inject({ method: 'POST', url: '/internal/open-finance/positions', headers: requestHeaders, payload: payload as object });

  it('recusa chamada sem token interno', async () => {
    expect((await post(body, {})).statusCode).toBe(401);
    expect(db.investment.upsert).not.toHaveBeenCalled();
  });

  it('recusa token de outro destinatario', async () => {
    const response = await post(body, { 'x-service-token': signInternalToken('billing-service') });

    expect(response.statusCode).toBe(401);
  });

  it('recusa outro servico interno, mesmo com token valido', async () => {
    const response = await post(body, { 'x-service-token': tokenFrom('auth-service') });

    expect(response.statusCode).toBe(403);
    expect(db.investment.upsert).not.toHaveBeenCalled();
  });

  it('valida o payload', async () => {
    expect((await post({ ...body, userId: 'x' })).statusCode).toBe(400);
  });

  it('grava posicoes idempotentes por externalId', async () => {
    const response = await post(body);

    expect(response.statusCode).toBe(204);
    expect(db.investment.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { externalId: 'inv-1' },
      create: expect.objectContaining({
        userId: USER_ID,
        source: 'open_finance',
        connectionId: CONNECTION_ID,
        institution: 'Nubank',
        sharedWithFamily: false,
        startDate: new Date('2025-01-10'),
      }),
    }));
    expect(db.financing.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { externalId: 'loan-1' },
      create: expect.objectContaining({ userId: USER_ID, outstandingAmount: 25000, cet: 0.29 }),
    }));
  });

  it('vincula as posições à instituição do core quando o id vem no pedido', async () => {
    const institutionId = '33333333-3333-4333-8333-333333333333';

    expect((await post({ ...body, institutionId })).statusCode).toBe(204);

    expect(db.investment.upsert.mock.calls[0][0].create).toMatchObject({ institution: 'Nubank', institutionId });
    expect(db.investment.upsert.mock.calls[0][0].update).toMatchObject({ institutionId });
    expect(db.financing.upsert.mock.calls[0][0].create).toMatchObject({ institutionId });
  });

  it('atrela os investimentos (e só eles) à conta de investimentos do core', async () => {
    const accountId = '44444444-4444-4444-8444-444444444444';

    expect((await post({ ...body, accountId })).statusCode).toBe(204);

    expect(db.investment.upsert.mock.calls[0][0].create).toMatchObject({ accountId });
    expect(db.investment.upsert.mock.calls[0][0].update).toMatchObject({ accountId });
    expect(db.financing.upsert.mock.calls[0][0].create).not.toHaveProperty('accountId');
  });

  it('sem accountId não mexe na conta já vinculada', async () => {
    await post(body);

    expect(db.investment.upsert.mock.calls[0][0].update).not.toHaveProperty('accountId');
  });

  it('sem institutionId (pedido antigo) não mexe no vínculo existente', async () => {
    await post(body);

    expect(db.investment.upsert.mock.calls[0][0].update).not.toHaveProperty('institutionId');
  });

  it('atualiza valores sem mexer no compartilhamento escolhido pelo usuario', async () => {
    await post(body);

    const { update } = db.investment.upsert.mock.calls[0][0];
    expect(update).toMatchObject({ currentValue: 2000, lastSyncedAt: expect.any(Date) });
    expect(update).not.toHaveProperty('sharedWithFamily');
    expect(update).not.toHaveProperty('userId');
  });

  it('nao inclui data de inicio ausente, deixando o padrao do banco', async () => {
    await post(body);

    expect(db.financing.upsert.mock.calls[0][0].create).not.toHaveProperty('startDate');
  });

  it('desvincula as posicoes mantidas, que voltam a ser editaveis', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/open-finance/positions/detach',
      headers,
      payload: { userId: USER_ID, connectionId: CONNECTION_ID },
    });

    expect(response.statusCode).toBe(204);
    const args = {
      where: { userId: USER_ID, connectionId: CONNECTION_ID, source: 'open_finance' },
      data: { source: 'manual', connectionId: null, externalId: null },
    };
    expect(db.investment.updateMany).toHaveBeenCalledWith(args);
    expect(db.financing.updateMany).toHaveBeenCalledWith(args);
  });

  it('remove as posicoes da conexao, escopado ao usuario', async () => {
    const response = await app.inject({
      method: 'DELETE',
      url: `/internal/open-finance/positions?userId=${USER_ID}&connectionId=${CONNECTION_ID}`,
      headers,
    });

    expect(response.statusCode).toBe(204);
    const where = { userId: USER_ID, connectionId: CONNECTION_ID, source: 'open_finance' };
    expect(db.investment.deleteMany).toHaveBeenCalledWith({ where });
    expect(db.financing.deleteMany).toHaveBeenCalledWith({ where });
  });
});

describe('verifyInternalToken', () => {
  it('rejeita token malformado', () => {
    expect(verifyInternalToken('abc')).toBeNull();
    expect(verifyInternalToken('a.b.c')).toBeNull();
  });

  it('rejeita assinatura adulterada', () => {
    const [header, payload] = signInternalToken('wealth-service').split('.');

    expect(verifyInternalToken(`${header}.${payload}.assinatura`)).toBeNull();
  });
});
