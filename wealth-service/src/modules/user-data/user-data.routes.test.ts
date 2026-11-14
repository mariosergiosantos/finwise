jest.mock('../../lib/prisma', () => ({
  prisma: {
    institution: { findMany: jest.fn(), deleteMany: jest.fn() },
    investment: { findMany: jest.fn(), deleteMany: jest.fn() },
    financing: { findMany: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
  },
}));

import { createPrivateKey, sign } from 'node:crypto';
import fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { prisma } from '../../lib/prisma';
import { internalUserDataRoutes } from './user-data.routes';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const USER_ID = '11111111-1111-4111-8111-111111111111';

/** Token como o emissor informado assinaria; no jest.setup todos usam o mesmo par de chaves. */
function tokenFrom(issuer: string): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'EdDSA', typ: 'JWT' })}.${encode({ iss: issuer, aud: 'wealth-service', iat: now, exp: now + 60 })}`;
  const key = createPrivateKey({ key: JSON.parse(process.env.INTERNAL_JWT_PRIVATE_KEY as string), format: 'jwk' });

  return `${unsigned}.${sign(null, Buffer.from(unsigned), key).toString('base64url')}`;
}

describe('rotas internas de dados do usuário (LGPD)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(internalUserDataRoutes, { prefix: '/internal/users' });
    await app.ready();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    jest.clearAllMocks();
    db.institution.findMany.mockResolvedValue([{ id: 'i1', name: 'Banco', products: [{ id: 'p1' }] }]);
    db.investment.findMany.mockResolvedValue([{ id: 'inv1' }]);
    db.financing.findMany.mockResolvedValue([{ id: 'f1' }]);
    db.institution.deleteMany.mockResolvedValue({ count: 1 });
    db.investment.deleteMany.mockResolvedValue({ count: 2 });
    db.financing.deleteMany.mockResolvedValue({ count: 3 });
  });

  const request = (method: 'GET' | 'DELETE', suffix: string, headers: Record<string, string> = {}) =>
    app.inject({ method, url: `/internal/users/${USER_ID}${suffix}`, headers });

  it('exporta instituições (com produtos), investimentos e financiamentos só do usuário', async () => {
    const res = await request('GET', '/export', { 'x-service-token': tokenFrom('auth-service') });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      service: 'wealth-service',
      data: {
        institutions: [{ id: 'i1', name: 'Banco', products: [{ id: 'p1' }] }],
        investments: [{ id: 'inv1' }],
        financings: [{ id: 'f1' }],
      },
    });
    expect(db.investment.findMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    expect(db.institution.findMany).toHaveBeenCalledWith({ where: { userId: USER_ID }, include: { products: true } });
  });

  it('elimina e devolve as contagens', async () => {
    const res = await request('DELETE', '', { 'x-service-token': tokenFrom('auth-service') });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ service: 'wealth-service', deleted: { investments: 2, financings: 3, institutions: 1 } });
    expect(db.investment.deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
  });

  it('sem token, 401; com token de outro serviço, 403; nada é lido nem apagado', async () => {
    expect((await request('GET', '/export')).statusCode).toBe(401);
    expect((await request('GET', '/export', { 'x-service-token': 'lixo' })).statusCode).toBe(401);
    expect((await request('DELETE', '', { 'x-service-token': tokenFrom('core-finance-service') })).statusCode).toBe(403);

    expect(db.investment.findMany).not.toHaveBeenCalled();
    expect(db.investment.deleteMany).not.toHaveBeenCalled();
  });

  it('recusa um userId que não é UUID', async () => {
    const res = await app.inject({ method: 'GET', url: '/internal/users/nao-e-uuid/export', headers: { 'x-service-token': tokenFrom('auth-service') } });

    expect(res.statusCode).toBe(400);
  });
});
