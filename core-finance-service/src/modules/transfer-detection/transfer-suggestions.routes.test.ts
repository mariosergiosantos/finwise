jest.mock('../../lib/prisma', () => ({ prisma: {} }));

jest.mock('../../lib/token-revocation', () => ({
  isUserRevoked: jest.fn().mockResolvedValue(false),
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn(), getFamilyMembership: jest.fn() },
}));

jest.mock('./transfer-detection.service', () => ({
  transferDetectionService: { listPendingSuggestions: jest.fn(), resolveSuggestion: jest.fn() },
}));

import { app } from '../../app';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { transferDetectionService } from './transfer-detection.service';

const service = transferDetectionService as unknown as { listPendingSuggestions: jest.Mock; resolveSuggestion: jest.Mock };
const billing = billingFeatureGateClient as unknown as { getFamilyMembership: jest.Mock };

const userId = 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1';
const otherMember = 'c24635a8-0d1c-4a7e-835f-3fe4de4224d2';
const suggestionId = 'd24635a8-0d1c-4a7e-835f-3fe4de4224d3';

function authHeaders() {
  return { authorization: `Bearer ${app.jwt.sign({ id: userId })}` };
}

const item = (id: string) => ({ id, date: '2026-11-10', amount: 150.5, description: 'PIX', accountName: 'Itau' });
const dto = { id: suggestionId, kind: 'pair', reason: 'own_transfer', expense: item('e1'), income: item('i1') };

beforeAll(async () => {
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  jest.resetAllMocks();
  billing.getFamilyMembership.mockResolvedValue({ memberIds: [userId, otherMember] });
});

describe('GET /transactions/transfer-suggestions', () => {
  it('exige autenticacao', async () => {
    const res = await app.inject({ method: 'GET', url: '/transactions/transfer-suggestions' });
    expect(res.statusCode).toBe(401);
    expect(service.listPendingSuggestions).not.toHaveBeenCalled();
  });

  it('lista as sugestoes do proprio usuario', async () => {
    service.listPendingSuggestions.mockResolvedValue([dto]);
    const res = await app.inject({ method: 'GET', url: '/transactions/transfer-suggestions', headers: authHeaders() });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ data: [dto] });
    expect(service.listPendingSuggestions).toHaveBeenCalledWith(userId);
  });

  it.each(['family', otherMember])('escopo %s devolve lista vazia sem consultar dados', async (scope) => {
    const res = await app.inject({
      method: 'GET',
      url: `/transactions/transfer-suggestions?scope=${scope}`,
      headers: authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ data: [] });
    expect(service.listPendingSuggestions).not.toHaveBeenCalled();
  });
});

describe.each(['accept', 'dismiss'] as const)('POST /transactions/transfer-suggestions/:id/%s', (action) => {
  const url = (id = suggestionId, query = '') => `/transactions/transfer-suggestions/${id}/${action}${query}`;

  it('exige autenticacao', async () => {
    const res = await app.inject({ method: 'POST', url: url() });
    expect(res.statusCode).toBe(401);
  });

  it('chama resolveSuggestion com o usuario e a acao', async () => {
    service.resolveSuggestion.mockResolvedValue({ ok: true });
    const res = await app.inject({ method: 'POST', url: url(), headers: authHeaders() });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(service.resolveSuggestion).toHaveBeenCalledWith(userId, suggestionId, action);
  });

  it('sugestao de outro usuario ou inexistente vira 404', async () => {
    service.resolveSuggestion.mockResolvedValue({ notFound: true });
    const res = await app.inject({ method: 'POST', url: url(), headers: authHeaders() });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ message: 'Sugestão não encontrada.' });
  });

  it('conflito vira 409', async () => {
    service.resolveSuggestion.mockResolvedValue({ conflict: true });
    const res = await app.inject({ method: 'POST', url: url(), headers: authHeaders() });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ message: 'Esta sugestão não pode mais ser aplicada.' });
  });

  it('id invalido vira 400', async () => {
    const res = await app.inject({ method: 'POST', url: url('nao-e-uuid'), headers: authHeaders() });
    expect(res.statusCode).toBe(400);
    expect(service.resolveSuggestion).not.toHaveBeenCalled();
  });

  it('escopo familiar vira 404 sem alterar nada', async () => {
    const res = await app.inject({ method: 'POST', url: url(suggestionId, '?scope=family'), headers: authHeaders() });
    expect(res.statusCode).toBe(404);
    expect(service.resolveSuggestion).not.toHaveBeenCalled();
  });
});
