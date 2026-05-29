jest.mock('../config/env', () => ({ env: { SERVICE_TOKEN: 'secret-token' } }));

import { verifyServiceToken } from './verify-service-token';

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

describe('verifyServiceToken', () => {
  it('aceita token válido (string)', async () => {
    const reply = makeReply();
    await verifyServiceToken({ headers: { 'x-service-token': 'secret-token' }, log: { warn: jest.fn() } } as any, reply);
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('aceita token válido em array de header', async () => {
    const reply = makeReply();
    await verifyServiceToken({ headers: { 'x-service-token': ['secret-token'] }, log: { warn: jest.fn() } } as any, reply);
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('rejeita token inválido com 401', async () => {
    const reply = makeReply();
    const request: any = { headers: { 'x-service-token': 'wrong' }, method: 'POST', url: '/internal', log: { warn: jest.fn() } };
    await verifyServiceToken(request, reply);
    expect(request.log.warn).toHaveBeenCalled();
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Unauthorized' });
  });
});
