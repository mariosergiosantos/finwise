jest.mock('./user-data.service', () => ({
  userDataService: { export: jest.fn(), purge: jest.fn() },
}));

import { app } from '../../app';
import { internalServiceHeader } from '../../test/integration/helpers/auth';
import { userDataService } from './user-data.service';

const service = userDataService as unknown as Record<string, jest.Mock>;
const userId = '11111111-1111-4111-8111-111111111111';

beforeAll(async () => {
  await app.ready();
});

afterEach(() => {
  jest.clearAllMocks();
});

afterAll(async () => {
  await app.close();
});

describe('rotas internas de dados do usuário (LGPD)', () => {
  it.each([
    ['GET', `/internal/users/${userId}/export`, 'export'],
    ['DELETE', `/internal/users/${userId}`, 'purge'],
  ] as const)('%s %s: sem token, 401; outro serviço, 403; nada é executado', async (method, url, fn) => {
    expect((await app.inject({ method, url })).statusCode).toBe(401);
    for (const issuer of ['core-finance-service', 'billing-service', 'wealth-service']) {
      expect((await app.inject({ method, url, headers: internalServiceHeader(issuer) })).statusCode).toBe(403);
    }
    expect(service[fn]).not.toHaveBeenCalled();
  });

  it('o auth-service exporta e elimina', async () => {
    service.export.mockResolvedValue({ aiInsights: [] });
    service.purge.mockResolvedValue({ aiInsights: 2 });
    const headers = internalServiceHeader('auth-service');

    const exported = await app.inject({ method: 'GET', url: `/internal/users/${userId}/export`, headers });
    expect(exported.statusCode).toBe(200);
    expect(exported.json()).toEqual({ service: 'ai-service', data: { aiInsights: [] } });

    const purged = await app.inject({ method: 'DELETE', url: `/internal/users/${userId}`, headers });
    expect(purged.statusCode).toBe(200);
    expect(purged.json()).toEqual({ service: 'ai-service', deleted: { aiInsights: 2 } });
    expect(service.purge).toHaveBeenCalledWith(userId);
  });

  it('recusa userId que não é UUID', async () => {
    const res = await app.inject({ method: 'GET', url: '/internal/users/xyz/export', headers: internalServiceHeader('auth-service') });

    expect(res.statusCode).toBe(400);
  });
});
