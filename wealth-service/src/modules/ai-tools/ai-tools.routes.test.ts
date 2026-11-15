const serviceMocks = { investments: jest.fn(), financings: jest.fn() };
jest.mock('./ai-tools.service', () => ({ wealthAiToolsService: serviceMocks }));

const resolveDataScopeMock = jest.fn();
jest.mock('../../lib/data-scope', () => ({
  ...jest.requireActual('../../lib/data-scope'),
  resolveDataScope: (...args: unknown[]) => resolveDataScopeMock(...args),
}));

import { createPrivateKey, randomUUID, sign } from 'node:crypto';
import fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { aiToolsRoutes } from './ai-tools.routes';

const userId = randomUUID();
const memberId = randomUUID();
const scope = { requesterId: userId, mode: 'self', sharedOwnerIds: [], includeOwn: true };

/** Token como o emissor informado assinaria; no jest.setup todos usam o mesmo par de chaves. */
function tokenFrom(issuer: string): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'EdDSA', typ: 'JWT' })}.${encode({ iss: issuer, aud: 'wealth-service', iat: now, exp: now + 60 })}`;
  const key = createPrivateKey({ key: JSON.parse(process.env.INTERNAL_JWT_PRIVATE_KEY as string), format: 'jwk' });

  return `${unsigned}.${sign(null, Buffer.from(unsigned), key).toString('base64url')}`;
}

const routes = [
  { url: '/internal/ai-tools/investments', method: 'investments' as const, body: { groupBy: 'institution' } },
  { url: '/internal/ai-tools/financings', method: 'financings' as const, body: { status: 'paid_off' } },
];

describe('rotas internas de ferramentas do chat (wealth)', () => {
  let app: FastifyInstance;

  const post = (url: string, payload: unknown, issuer: string | null = 'ai-service') =>
    app.inject({ method: 'POST', url, headers: issuer ? { 'x-service-token': tokenFrom(issuer) } : {}, payload: payload as Record<string, unknown> });

  beforeAll(async () => {
    app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(aiToolsRoutes, { prefix: '/internal/ai-tools' });
    await app.ready();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    resolveDataScopeMock.mockResolvedValue(scope);
    serviceMocks.investments.mockResolvedValue({ ok: true });
    serviceMocks.financings.mockResolvedValue({ ok: true });
  });

  afterAll(() => app.close());

  describe.each(routes)('POST $url', ({ url, method, body }) => {
    it('exige token de serviço (401) e emissor ai-service (403)', async () => {
      expect((await post(url, { userId, ...body }, null)).statusCode).toBe(401);
      expect((await post(url, { userId, ...body }, 'auth-service')).statusCode).toBe(403);
      expect(serviceMocks[method]).not.toHaveBeenCalled();
      expect(resolveDataScopeMock).not.toHaveBeenCalled();
    });

    it('rejeita userId inválido, scope fora do formato e argumento inválido (400)', async () => {
      expect((await post(url, body)).statusCode).toBe(400);
      expect((await post(url, { userId: 'x', ...body })).statusCode).toBe(400);
      expect((await post(url, { userId, scope: 'todos', ...body })).statusCode).toBe(400);
      expect((await post(url, { userId, groupBy: 'banana', status: 'banana' })).statusCode).toBe(400);
      expect(serviceMocks[method]).not.toHaveBeenCalled();
    });

    it('resolve o escopo no servidor e chama o service com ele', async () => {
      const response = await post(url, { userId, scope: memberId, ...body });

      expect(response.statusCode).toBe(200);
      expect(resolveDataScopeMock).toHaveBeenCalledWith(userId, memberId);
      expect(serviceMocks[method].mock.calls[0][0]).toBe(scope);
    });

    it('usa self quando o pedido não traz scope', async () => {
      await post(url, { userId, ...body });
      expect(resolveDataScopeMock).toHaveBeenCalledWith(userId, 'self');
    });

    it('propaga 403 de membro fora do grupo sem consultar dados', async () => {
      resolveDataScopeMock.mockRejectedValue(Object.assign(new Error('Este usuário não faz parte do seu grupo familiar.'), { statusCode: 403 }));

      expect((await post(url, { userId, scope: memberId, ...body })).statusCode).toBe(403);
      expect(serviceMocks[method]).not.toHaveBeenCalled();
    });
  });

  it('aplica os padrões (groupBy=type, status=active)', async () => {
    await post('/internal/ai-tools/investments', { userId });
    await post('/internal/ai-tools/financings', { userId });
    expect(serviceMocks.investments.mock.calls[0][1]).toMatchObject({ groupBy: 'type' });
    expect(serviceMocks.financings.mock.calls[0][1]).toMatchObject({ status: 'active' });
  });
});
