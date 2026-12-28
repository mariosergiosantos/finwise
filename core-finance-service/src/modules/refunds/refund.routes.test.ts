jest.mock('./refund.service', () => ({ refundService: { listCandidates: jest.fn(), link: jest.fn(), unlink: jest.fn() } }));
// Sem Redis no teste unitario.
jest.mock('../../lib/token-revocation', () => ({ isUserRevoked: jest.fn().mockResolvedValue(false) }));

import { app } from '../../app';
import { refundService } from './refund.service';

const userId = 'b24635a8-0d1c-4a7e-835f-3fe4de4224d1';
const id = '11111111-1111-4111-8111-111111111111';
const originalId = '22222222-2222-4222-8222-222222222222';
const service = refundService as unknown as Record<'listCandidates' | 'link' | 'unlink', jest.Mock>;
const call = (method: 'GET' | 'POST' | 'DELETE', path: string, payload?: object, auth = true) =>
  app.inject({
    method, url: `/transactions/${path}`, payload,
    headers: auth ? { authorization: `Bearer ${app.jwt.sign({ id: userId })}` } : {},
  });

beforeAll(async () => { await app.ready(); });
afterAll(async () => { await app.close(); });
beforeEach(() => jest.resetAllMocks());

it.each([['GET', 'refund-candidates'], ['POST', 'refund-links'], ['DELETE', 'refund-links']] as const)('%s %s sem token responde 401', async (method, path) => {
  expect((await call(method, `${id}/${path}`, undefined, false)).statusCode).toBe(401);
});

it('candidatos: usa o usuário do token e a busca; 404 quando não é dele', async () => {
  service.listCandidates.mockResolvedValueOnce({ remaining: 10, candidates: [] }).mockResolvedValueOnce({ notFound: true });
  const res = await call('GET', `${id}/refund-candidates?search=%20loja%20`);
  expect(res.json()).toEqual({ remaining: 10, candidates: [] });
  expect(service.listCandidates).toHaveBeenCalledWith(userId, id, 'loja');
  expect((await call('GET', `${id}/refund-candidates`)).statusCode).toBe(404);
});

it('vincular: 204, 404 e 409 com explicação', async () => {
  service.link.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ notFound: true }).mockResolvedValueOnce({ conflict: true });
  const link = () => call('POST', `${id}/refund-links`, { originalIds: [originalId] });
  expect((await link()).statusCode).toBe(204);
  expect(service.link).toHaveBeenCalledWith(userId, id, [originalId]);
  expect((await link()).statusCode).toBe(404);
  const conflict = await link();
  expect(conflict.statusCode).toBe(409);
  expect(conflict.json().message).toContain('Não foi possível vincular');
});

it.each([[{ originalIds: [] }], [{ originalIds: ['x'] }], [{}]])('corpo inválido %j responde 400', async (body) => {
  expect((await call('POST', `${id}/refund-links`, body)).statusCode).toBe(400);
  expect(service.link).not.toHaveBeenCalled();
});

it('desfazer: 204 e 404', async () => {
  service.unlink.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ notFound: true });
  expect((await call('DELETE', `${id}/refund-links`)).statusCode).toBe(204);
  expect((await call('DELETE', `${id}/refund-links`)).statusCode).toBe(404);
});
