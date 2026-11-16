jest.mock('../../lib/prisma', () => ({
  prisma: {
    investment: { updateMany: jest.fn() },
    financing: { updateMany: jest.fn() },
  },
}));

import { createPrivateKey, sign } from 'node:crypto';
import fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { prisma } from '../../lib/prisma';
import { signInternalToken } from '../../lib/internal-jwt';
import { internalInstitutionRoutes } from './institution-sync.routes';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const USER_ID = '11111111-1111-4111-8111-111111111111';
const INSTITUTION_ID = '33333333-3333-4333-8333-333333333333';

function tokenFrom(issuer: string): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'EdDSA', typ: 'JWT' })}.${encode({ iss: issuer, aud: 'wealth-service', iat: now, exp: now + 60 })}`;
  const key = createPrivateKey({ key: JSON.parse(process.env.INTERNAL_JWT_PRIVATE_KEY as string), format: 'jwk' });

  return `${unsigned}.${sign(null, Buffer.from(unsigned), key).toString('base64url')}`;
}

describe('PATCH /internal/institutions/:id', () => {
  let app: FastifyInstance;
  const headers = { 'x-service-token': tokenFrom('core-finance-service') };

  beforeAll(async () => {
    app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(internalInstitutionRoutes, { prefix: '/internal/institutions' });
    await app.ready();
  });

  afterAll(() => app.close());
  beforeEach(() => {
    jest.clearAllMocks();
    db.investment.updateMany.mockResolvedValue({ count: 2 });
    db.financing.updateMany.mockResolvedValue({ count: 1 });
  });

  const patch = (payload: unknown, requestHeaders: Record<string, string> = headers, id = INSTITUTION_ID) =>
    app.inject({ method: 'PATCH', url: `/internal/institutions/${id}`, headers: requestHeaders, payload: payload as object });

  it('recusa chamada sem token', async () => {
    expect((await patch({ userId: USER_ID, name: 'Novo' }, {})).statusCode).toBe(401);
    expect(db.investment.updateMany).not.toHaveBeenCalled();
  });

  it('recusa token de outro destinatário', async () => {
    const response = await patch({ userId: USER_ID, name: 'Novo' }, { 'x-service-token': signInternalToken('billing-service') });

    expect(response.statusCode).toBe(401);
  });

  it('recusa outro serviço interno, mesmo com token válido', async () => {
    const response = await patch({ userId: USER_ID, name: 'Novo' }, { 'x-service-token': tokenFrom('auth-service') });

    expect(response.statusCode).toBe(403);
    expect(db.investment.updateMany).not.toHaveBeenCalled();
  });

  it('valida id, usuário e nome', async () => {
    expect((await patch({ userId: 'x', name: 'Novo' })).statusCode).toBe(400);
    expect((await patch({ userId: USER_ID, name: '   ' })).statusCode).toBe(400);
    expect((await patch({ userId: USER_ID, name: 'Novo' }, headers, 'nao-e-uuid')).statusCode).toBe(400);
  });

  it('atualiza a cópia do nome só das linhas do usuário vinculadas à instituição', async () => {
    const response = await patch({ userId: USER_ID, name: '  Itaú Unibanco  ' });

    expect(response.statusCode).toBe(204);
    const args = { where: { userId: USER_ID, institutionId: INSTITUTION_ID }, data: { institution: 'Itaú Unibanco' } };
    expect(db.investment.updateMany).toHaveBeenCalledWith(args);
    expect(db.financing.updateMany).toHaveBeenCalledWith(args);
  });
});
