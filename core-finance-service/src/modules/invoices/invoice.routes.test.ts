const parseMock = jest.fn();

jest.mock('./invoice.controller', () => ({
  InvoiceController: { parse: (...args: unknown[]) => parseMock(...args) },
}));
jest.mock('../../middlewares/verify-jwt', () => ({
  verifyJWT: async (request: { user?: unknown; headers: Record<string, string | undefined> }) => {
    request.user = { sub: request.headers['x-test-user'] ?? 'user-a' };
  },
}));

import rateLimit from '@fastify/rate-limit';
import fastify, { type FastifyInstance } from 'fastify';
import { rateLimitErrorResponse } from '../../lib/rate-limit-error';
import { invoiceRoutes } from './invoice.routes';

describe('POST /invoices/parse — rate limit por usuário (IMP-07)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = fastify();
    await app.register(rateLimit, { global: false, errorResponseBuilder: rateLimitErrorResponse });
    await app.register(invoiceRoutes, { prefix: '/invoices' });
    await app.ready();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    parseMock.mockReset();
    parseMock.mockImplementation(async (_request: unknown, reply: { status(code: number): { send(body: unknown): unknown } }) =>
      reply.status(200).send({ ok: true }),
    );
  });

  const post = (user: string) => app.inject({ method: 'POST', url: '/invoices/parse', headers: { 'x-test-user': user } });

  it('passa de 10 arquivos por hora para o mesmo usuário: 429 em português, sem chegar ao controller', async () => {
    for (let i = 0; i < 10; i++) expect((await post('user-heavy')).statusCode).toBe(200);
    expect(parseMock).toHaveBeenCalledTimes(10);

    const blocked = await post('user-heavy');

    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().message).toMatch(/Muitas importações|Muitas requisições/);
    expect(blocked.json().message).not.toMatch(/Rate limit/i);
    expect(parseMock).toHaveBeenCalledTimes(10);
  });

  it('o limite é por usuário, não por IP: outro usuário no mesmo IP segue livre', async () => {
    for (let i = 0; i < 11; i++) await post('user-noisy');

    expect((await post('user-quiet')).statusCode).toBe(200);
  });
});
