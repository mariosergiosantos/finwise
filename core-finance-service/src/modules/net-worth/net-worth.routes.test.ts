jest.mock('./net-worth.service', () => ({ netWorthService: { history: jest.fn() } }));
// Sem Redis no teste unitario.
jest.mock('../../lib/token-revocation', () => ({ isUserRevoked: jest.fn().mockResolvedValue(false) }));
jest.mock('../../lib/billing-service.client', () => ({ billingFeatureGateClient: { hasFeatureAccess: jest.fn() } }));

import { app } from '../../app';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { netWorthService } from './net-worth.service';

const userId = 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1';
const history = netWorthService.history as jest.Mock;
const hasFeature = billingFeatureGateClient.hasFeatureAccess as jest.Mock;
const get = (query = '', headers: Record<string, string> = { authorization: `Bearer ${app.jwt.sign({ id: userId })}` }) =>
  app.inject({ method: 'GET', url: `/analytics/net-worth/history${query}`, headers });

beforeAll(async () => { await app.ready(); });
afterAll(async () => { await app.close(); });
beforeEach(() => {
  history.mockReset().mockResolvedValue({ months: [] });
  hasFeature.mockReset().mockResolvedValue(true);
});

describe('GET /analytics/net-worth/history', () => {
  it('sem token responde 401', async () => {
    expect((await get('', {})).statusCode).toBe(401);
  });

  it('exige o plano com investimentos e financiamentos', async () => {
    hasFeature.mockResolvedValue(false);
    expect((await get()).statusCode).toBe(402);
    expect(hasFeature).toHaveBeenCalledWith(userId, 'wealth_management');
    expect(history).not.toHaveBeenCalled();
  });

  it('padrão de 12 meses, no escopo do próprio usuário', async () => {
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ months: [] });
    expect(history).toHaveBeenCalledWith(expect.objectContaining({ requesterId: userId, mode: 'self' }), 12);
  });

  it.each(['?months=0', '?months=13', '?months=abc'])('%s responde 400', async (query) => {
    expect((await get(query)).statusCode).toBe(400);
    expect(history).not.toHaveBeenCalled();
  });

  it('falha interna vira 500 sem detalhe técnico', async () => {
    history.mockRejectedValue(new Error('segredo do banco'));
    const res = await get();
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('segredo');
  });
});
