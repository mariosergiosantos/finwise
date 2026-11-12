const mocks = {
  service: {
    createConnectToken: jest.fn(),
    confirmConnection: jest.fn(),
    list: jest.fn(),
    remove: jest.fn(),
    requestSync: jest.fn(),
    revokeAllForUser: jest.fn(),
  },
  webhook: { receive: jest.fn() },
  cards: { listBills: jest.fn(), getCommitments: jest.fn() },
};

jest.mock('./open-finance.container', () => ({ getOpenFinance: () => mocks }));
jest.mock('../../middlewares/verify-jwt', () => ({
  verifyJWT: async (request: { user?: unknown }) => {
    request.user = { sub: '11111111-1111-4111-8111-111111111111' };
  },
}));
jest.mock('../../middlewares/verify-service-token', () => ({
  verifyServiceToken: async (request: { serviceIssuer?: string; headers: Record<string, string> }, reply: { status(code: number): { send(body: unknown): void } }) => {
    if (!request.headers['x-service-token']) reply.status(401).send({ message: 'unauthorized' });
    request.serviceIssuer = 'auth-service';
  },
}));
jest.mock('../../middlewares/require-internal-issuer', () => ({
  requireInternalIssuer: () => async () => undefined,
}));

import fastify, { type FastifyInstance } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { internalOpenFinanceRoutes, openFinanceRoutes } from './open-finance.routes';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CONNECTION_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';

describe('rotas de Open Finance', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(rateLimit, { global: false });
    await app.register(openFinanceRoutes, { prefix: '/open-finance' });
    await app.register(internalOpenFinanceRoutes, { prefix: '/internal/open-finance' });
    await app.ready();
  });

  afterAll(() => app.close());
  beforeEach(() => jest.resetAllMocks());

  describe('POST /webhooks/pluggy', () => {
    const post = (headers: Record<string, string> = {}) =>
      app.inject({ method: 'POST', url: '/open-finance/webhooks/pluggy', headers, payload: { event: 'item/updated' } });

    it('passa o segredo do header ao servico', async () => {
      mocks.webhook.receive.mockResolvedValue('accepted');

      const response = await post({ 'x-pluggy-webhook-secret': 'segredo' });

      expect(response.statusCode).toBe(200);
      expect(mocks.webhook.receive).toHaveBeenCalledWith('segredo', { event: 'item/updated' });
    });

    it('responde 401 sem segredo valido', async () => {
      mocks.webhook.receive.mockResolvedValue('unauthorized');

      expect((await post()).statusCode).toBe(401);
    });

    it('responde 200 para evento ignorado, senao a Pluggy reenviaria', async () => {
      mocks.webhook.receive.mockResolvedValue('ignored');

      expect((await post()).statusCode).toBe(200);
    });

    it('responde 5xx em falha do banco para haver nova tentativa', async () => {
      mocks.webhook.receive.mockRejectedValue(new Error('banco fora'));

      expect((await post()).statusCode).toBe(500);
    });
  });

  describe('POST /connect-token', () => {
    const post = (payload: object = {}) => app.inject({ method: 'POST', url: '/open-finance/connect-token', payload });

    it('devolve o token', async () => {
      mocks.service.createConnectToken.mockResolvedValue({ connectToken: 't', connectorIds: [1] });

      const response = await post();

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ connectToken: 't', connectorIds: [1] });
      expect(mocks.service.createConnectToken).toHaveBeenCalledWith(USER_ID, undefined);
    });

    it('repassa a conexao a reconectar', async () => {
      mocks.service.createConnectToken.mockResolvedValue({ connectToken: 't', connectorIds: [], itemId: ITEM_ID });

      await post({ connectionId: CONNECTION_ID });

      expect(mocks.service.createConnectToken).toHaveBeenCalledWith(USER_ID, CONNECTION_ID);
    });

    it('responde 402 no formato que o front ja reconhece como upgrade', async () => {
      mocks.service.createConnectToken.mockResolvedValue({ upgradeRequired: true });

      const response = await post();

      expect(response.statusCode).toBe(402);
      expect(response.json()).toMatchObject({ featureKey: 'open_finance_connections' });
    });

    it('responde 402 ao atingir o limite', async () => {
      mocks.service.createConnectToken.mockResolvedValue({
        limitReached: true,
        current: 3,
        limit: 3,
        featureKey: 'open_finance_connections',
      });

      const response = await post();

      expect(response.statusCode).toBe(402);
      expect(response.json()).toMatchObject({ current: 3, limit: 3 });
    });

    it('responde 403 com codigo proprio quando falta o consentimento', async () => {
      mocks.service.createConnectToken.mockResolvedValue({ consentRequired: true });

      const response = await post();

      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code: 'OPEN_FINANCE_CONSENT_REQUIRED' });
    });

    it('responde 404 para conexao alheia', async () => {
      mocks.service.createConnectToken.mockResolvedValue({ notFound: true });

      expect((await post({ connectionId: CONNECTION_ID })).statusCode).toBe(404);
    });
  });

  describe('conexoes', () => {
    it('confirma um item', async () => {
      mocks.service.confirmConnection.mockResolvedValue({
        id: CONNECTION_ID,
        connectorName: 'Nubank',
        status: 'connecting',
      });

      const response = await app.inject({
        method: 'POST',
        url: '/open-finance/connections',
        payload: { itemId: ITEM_ID },
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ id: CONNECTION_ID, connectorName: 'Nubank', status: 'connecting' });
      expect(mocks.service.confirmConnection).toHaveBeenCalledWith(USER_ID, ITEM_ID);
    });

    it('responde 404 para item de outro usuario', async () => {
      mocks.service.confirmConnection.mockResolvedValue({ notFound: true });

      const response = await app.inject({
        method: 'POST',
        url: '/open-finance/connections',
        payload: { itemId: ITEM_ID },
      });

      expect(response.statusCode).toBe(404);
    });

    it('recusa itemId invalido', async () => {
      const response = await app.inject({ method: 'POST', url: '/open-finance/connections', payload: { itemId: 'x' } });

      expect(response.statusCode).toBe(400);
    });

    it('lista as conexoes', async () => {
      mocks.service.list.mockResolvedValue([{ id: CONNECTION_ID }]);

      const response = await app.inject({ method: 'GET', url: '/open-finance/connections' });

      expect(response.json()).toEqual([{ id: CONNECTION_ID }]);
    });

    it('mantem os dados por padrao ao desconectar', async () => {
      mocks.service.remove.mockResolvedValue({ ok: true });

      const response = await app.inject({ method: 'DELETE', url: `/open-finance/connections/${CONNECTION_ID}` });

      expect(response.statusCode).toBe(204);
      expect(mocks.service.remove).toHaveBeenCalledWith(USER_ID, CONNECTION_ID, true);
    });

    it('apaga os dados quando keepData=false', async () => {
      mocks.service.remove.mockResolvedValue({ ok: true });

      await app.inject({ method: 'DELETE', url: `/open-finance/connections/${CONNECTION_ID}?keepData=false` });

      expect(mocks.service.remove).toHaveBeenCalledWith(USER_ID, CONNECTION_ID, false);
    });

    it('responde 404 ao desconectar conexao alheia', async () => {
      mocks.service.remove.mockResolvedValue({ notFound: true });

      const response = await app.inject({ method: 'DELETE', url: `/open-finance/connections/${CONNECTION_ID}` });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('POST /connections/:id/sync', () => {
    const sync = () => app.inject({ method: 'POST', url: `/open-finance/connections/${CONNECTION_ID}/sync` });

    it('responde 202 e informa se o banco foi consultado', async () => {
      mocks.service.requestSync.mockResolvedValue({ requested: true, bankRefresh: 'requested' });

      const response = await sync();

      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({ bankRefresh: 'requested' });
      expect(mocks.service.requestSync).toHaveBeenCalledWith(USER_ID, CONNECTION_ID);
    });

    it('responde 429 com Retry-After durante o cooldown', async () => {
      mocks.service.requestSync.mockResolvedValue({ tooSoon: true, retryAfterSeconds: 1200 });

      const response = await sync();

      expect(response.statusCode).toBe(429);
      expect(response.headers['retry-after']).toBe('1200');
      expect(response.json()).toMatchObject({ code: 'OPEN_FINANCE_SYNC_COOLDOWN', retryAfterSeconds: 1200 });
    });

    it.each([
      [{ notFound: true }, 404, undefined],
      [{ reconnectRequired: true }, 409, 'OPEN_FINANCE_RECONNECT_REQUIRED'],
      [{ upgradeRequired: true }, 402, undefined],
      [{ consentRequired: true }, 403, 'OPEN_FINANCE_CONSENT_REQUIRED'],
    ])('traduz %o para %i', async (result, status, code) => {
      mocks.service.requestSync.mockResolvedValue(result);

      const response = await sync();

      expect(response.statusCode).toBe(status);
      if (code) expect(response.json()).toMatchObject({ code });
    });

    it('recusa id invalido', async () => {
      const response = await app.inject({ method: 'POST', url: '/open-finance/connections/nao-uuid/sync' });

      expect(response.statusCode).toBe(400);
      expect(mocks.service.requestSync).not.toHaveBeenCalled();
    });
  });

  describe('cartoes', () => {
    it('lista faturas da conta', async () => {
      mocks.cards.listBills.mockResolvedValue([{ id: 'b1' }]);

      const response = await app.inject({ method: 'GET', url: `/open-finance/accounts/${CONNECTION_ID}/bills` });

      expect(response.json()).toEqual([{ id: 'b1' }]);
      expect(mocks.cards.listBills).toHaveBeenCalledWith(USER_ID, CONNECTION_ID);
    });

    it('responde 404 para conta alheia', async () => {
      mocks.cards.listBills.mockResolvedValue({ notFound: true });

      const response = await app.inject({ method: 'GET', url: `/open-finance/accounts/${CONNECTION_ID}/bills` });

      expect(response.statusCode).toBe(404);
    });

    it('devolve os compromissos futuros', async () => {
      mocks.cards.getCommitments.mockResolvedValue({ total: 0, months: [] });

      const response = await app.inject({ method: 'GET', url: '/open-finance/commitments' });

      expect(response.json()).toEqual({ total: 0, months: [] });
    });
  });

  describe('rota interna', () => {
    it('revoga as conexoes do usuario', async () => {
      mocks.service.revokeAllForUser.mockResolvedValue({ revoked: 2 });

      const response = await app.inject({
        method: 'DELETE',
        url: `/internal/open-finance/users/${USER_ID}`,
        headers: { 'x-service-token': 'token' },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ revoked: 2 });
    });

    it('exige token interno', async () => {
      const response = await app.inject({ method: 'DELETE', url: `/internal/open-finance/users/${USER_ID}` });

      expect(response.statusCode).toBe(401);
    });
  });
});
