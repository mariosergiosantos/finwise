jest.mock('./user-data.service', () => ({
  userDataService: { export: jest.fn(), cancelSubscription: jest.fn(), leaveFamily: jest.fn(), purge: jest.fn() },
}));

import { randomUUID } from 'node:crypto';
import { app } from '../../app';
import { internalServiceHeader } from '../../test/integration/helpers/auth';
import { userDataService } from './user-data.service';

const service = userDataService as unknown as Record<string, jest.Mock>;
const userId = randomUUID();

beforeAll(async () => {
  await app.ready();
});

afterEach(() => {
  jest.clearAllMocks();
});

afterAll(async () => {
  await app.close();
});

const routes = [
  ['GET', `/internal/users/${userId}/export`, 'export'],
  ['POST', `/internal/users/${userId}/cancel-subscription`, 'cancelSubscription'],
  ['POST', `/internal/users/${userId}/leave-family`, 'leaveFamily'],
  ['DELETE', `/internal/users/${userId}`, 'purge'],
] as const;

describe('rotas internas de dados do usuário (LGPD)', () => {
  it.each(routes)('%s %s: sem token, 401; outro serviço, 403; nada é executado', async (method, url, fn) => {
    expect((await app.inject({ method, url })).statusCode).toBe(401);
    for (const issuer of ['core-finance-service', 'ai-service']) {
      expect((await app.inject({ method, url, headers: internalServiceHeader(issuer) })).statusCode).toBe(403);
    }
    expect(service[fn]).not.toHaveBeenCalled();
  });

  it('o auth-service exporta', async () => {
    service.export.mockResolvedValue({ subscription: null });

    const res = await app.inject({ method: 'GET', url: routes[0][1], headers: internalServiceHeader('auth-service') });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ service: 'billing-service', data: { subscription: null } });
    expect(service.export).toHaveBeenCalledWith(userId);
  });

  it('o auth-service cancela a cobrança', async () => {
    service.cancelSubscription.mockResolvedValue({ cancelled: true });

    const res = await app.inject({ method: 'POST', url: routes[1][1], headers: internalServiceHeader('auth-service') });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ service: 'billing-service', cancelled: true });
  });

  it('o auth-service tira a pessoa do grupo familiar (AUTH-04)', async () => {
    service.leaveFamily.mockResolvedValue({ leftGroup: true, dissolvedOwnGroup: false });

    const res = await app.inject({ method: 'POST', url: routes[2][1], headers: internalServiceHeader('auth-service') });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ service: 'billing-service', leftGroup: true, dissolvedOwnGroup: false });
    expect(service.leaveFamily).toHaveBeenCalledWith(userId);
  });

  it('o auth-service elimina, e uma falha do gateway vira erro (para o job tentar de novo)', async () => {
    service.purge.mockResolvedValueOnce({ subscriptions: 1 });
    const ok = await app.inject({ method: 'DELETE', url: routes[3][1], headers: internalServiceHeader('auth-service') });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ service: 'billing-service', deleted: { subscriptions: 1 } });

    service.purge.mockRejectedValueOnce(new Error('gateway fora do ar'));
    const failed = await app.inject({ method: 'DELETE', url: routes[3][1], headers: internalServiceHeader('auth-service') });
    expect(failed.statusCode).toBeGreaterThanOrEqual(500);
  });

  it('recusa userId que não é UUID', async () => {
    const res = await app.inject({ method: 'GET', url: '/internal/users/xyz/export', headers: internalServiceHeader('auth-service') });

    expect(res.statusCode).toBe(400);
  });
});
