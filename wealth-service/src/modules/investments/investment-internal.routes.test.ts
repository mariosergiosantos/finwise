jest.mock('../../lib/prisma', () => ({
  prisma: { investment: { count: jest.fn() } },
}));

import { createPrivateKey, sign } from 'node:crypto';
import fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { prisma } from '../../lib/prisma';
import { signInternalToken } from '../../lib/internal-jwt';
import { internalInvestmentRoutes } from './investment-internal.routes';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const USER_ID = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_ID = '44444444-4444-4444-8444-444444444444';

function tokenFrom(issuer: string): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'EdDSA', typ: 'JWT' })}.${encode({ iss: issuer, aud: 'wealth-service', iat: now, exp: now + 60 })}`;
  const key = createPrivateKey({ key: JSON.parse(process.env.INTERNAL_JWT_PRIVATE_KEY as string), format: 'jwk' });

  return `${unsigned}.${sign(null, Buffer.from(unsigned), key).toString('base64url')}`;
}

describe('GET /internal/investments/count', () => {
  let app: FastifyInstance;
  const headers = { 'x-service-token': tokenFrom('core-finance-service') };

  beforeAll(async () => {
    app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(internalInvestmentRoutes, { prefix: '/internal/investments' });
    await app.ready();
  });

  afterAll(() => app.close());
  beforeEach(() => {
    jest.clearAllMocks();
    db.investment.count.mockResolvedValue(3);
  });

  const get = (query: string, requestHeaders: Record<string, string> = headers) =>
    app.inject({ method: 'GET', url: `/internal/investments/count?${query}`, headers: requestHeaders });

  it('recusa chamada sem token, com token de outro destinatário e de outro serviço', async () => {
    const query = `userId=${USER_ID}&accountId=${ACCOUNT_ID}`;

    expect((await get(query, {})).statusCode).toBe(401);
    expect((await get(query, { 'x-service-token': signInternalToken('billing-service') })).statusCode).toBe(401);
    expect((await get(query, { 'x-service-token': tokenFrom('auth-service') })).statusCode).toBe(403);
    expect(db.investment.count).not.toHaveBeenCalled();
  });

  it('valida userId e accountId', async () => {
    expect((await get(`userId=x&accountId=${ACCOUNT_ID}`)).statusCode).toBe(400);
    expect((await get(`userId=${USER_ID}`)).statusCode).toBe(400);
  });

  it('devolve quantas posições do usuário estão atreladas à conta', async () => {
    const response = await get(`userId=${USER_ID}&accountId=${ACCOUNT_ID}`);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ count: 3 });
    expect(db.investment.count).toHaveBeenCalledWith({ where: { userId: USER_ID, accountId: ACCOUNT_ID } });
  });
});
