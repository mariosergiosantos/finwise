jest.mock('./cash-forecast.service', () => ({ cashForecastService: { forecast: jest.fn(), ignore: jest.fn(), restore: jest.fn() } }));
// Sem Redis no teste unitario.
jest.mock('../../lib/token-revocation', () => ({ isUserRevoked: jest.fn().mockResolvedValue(false) }));
jest.mock('../../lib/billing-service.client', () => ({ billingFeatureGateClient: { hasFeatureAccess: jest.fn() } }));

import { app } from '../../app';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { cashForecastService } from './cash-forecast.service';

const userId = 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1';
const service = cashForecastService as unknown as Record<'forecast' | 'ignore' | 'restore', jest.Mock>;
const hasFeature = billingFeatureGateClient.hasFeatureAccess as jest.Mock;
const base = '/analytics/cash-forecast';
const call = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object, token = app.jwt.sign({ id: userId })) =>
  app.inject({ method, url, ...(payload ? { payload } : {}), headers: token ? { authorization: `Bearer ${token}` } : {} });

beforeAll(async () => { await app.ready(); });
afterAll(async () => { await app.close(); });
beforeEach(() => {
  jest.clearAllMocks();
  service.forecast.mockResolvedValue({ days: [] });
  hasFeature.mockResolvedValue(true);
});

describe('/analytics/cash-forecast', () => {
  it.each([['GET', base], ['POST', `${base}/ignored`], ['DELETE', `${base}/ignored?itemKey=k`]] as const)('%s %s exige login e plano', async (method, url) => {
    const payload = method === 'POST' ? { itemKey: 'k' } : undefined;
    expect((await call(method, url, payload, '')).statusCode).toBe(401);
    hasFeature.mockResolvedValue(false);
    expect((await call(method, url, payload)).statusCode).toBe(402);
    expect(hasFeature).toHaveBeenCalledWith(userId, 'advanced_analytics');
  });

  it('30 dias por padrão, no escopo próprio; aceita até 90', async () => {
    expect((await call('GET', base)).json()).toEqual({ days: [] });
    expect(service.forecast).toHaveBeenLastCalledWith(expect.objectContaining({ requesterId: userId, mode: 'self' }), 30);
    await call('GET', `${base}?days=90`);
    expect(service.forecast).toHaveBeenLastCalledWith(expect.anything(), 90);
    expect((await call('GET', `${base}?days=91`)).statusCode).toBe(400);
  });

  it('ignora e volta atrás, sempre para o usuário do token', async () => {
    const key = 'detected:a1:expense:loja azul & cia';
    expect((await call('POST', `${base}/ignored`, { itemKey: key })).statusCode).toBe(204);
    expect(service.ignore).toHaveBeenCalledWith(userId, key);
    expect((await call('DELETE', `${base}/ignored?itemKey=${encodeURIComponent(key)}`)).statusCode).toBe(204);
    expect(service.restore).toHaveBeenCalledWith(userId, key);
    expect((await call('POST', `${base}/ignored`, { itemKey: ' ' })).statusCode).toBe(400);
  });

  it('falha interna vira 500 sem detalhe técnico', async () => {
    service.forecast.mockRejectedValue(new Error('segredo do banco'));
    const res = await call('GET', base);
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('segredo');
  });
});
