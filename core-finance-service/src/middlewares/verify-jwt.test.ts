jest.mock('../lib/token-revocation', () => ({
  isUserRevoked: jest.fn(),
}));

import { verifyJWT } from './verify-jwt';
import { isUserRevoked } from '../lib/token-revocation';

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

describe('verifyJWT', () => {
  beforeEach(() => {
    (isUserRevoked as jest.Mock).mockReset().mockResolvedValue(false);
  });

  it('normaliza request.user com sub (a partir de id) e token do header', async () => {
    const request: any = {
      jwtVerify: jest.fn().mockResolvedValue(undefined),
      user: { id: 'user-1' },
      headers: { authorization: 'Bearer abc.def' },
      log: { warn: jest.fn() },
    };
    const reply = makeReply();
    await verifyJWT(request, reply);
    expect(request.user).toEqual({ sub: 'user-1', token: 'abc.def' });
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('responde 401 quando a conta do usuario foi revogada (soft-delete)', async () => {
    (isUserRevoked as jest.Mock).mockResolvedValue(true);
    const request: any = {
      jwtVerify: jest.fn().mockResolvedValue(undefined),
      user: { id: 'user-deleted' },
      headers: { authorization: 'Bearer abc.def' },
      log: { warn: jest.fn() },
    };
    const reply = makeReply();
    await verifyJWT(request, reply);
    expect(isUserRevoked).toHaveBeenCalledWith('user-deleted');
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Unauthorized. Invalid or missing token.' });
  });

  it('usa sub do token quando id ausente e token vazio sem header', async () => {
    const request: any = {
      jwtVerify: jest.fn().mockResolvedValue(undefined),
      user: { sub: 'user-2' },
      headers: {},
      log: { warn: jest.fn() },
    };
    await verifyJWT(request, makeReply());
    expect(request.user).toEqual({ sub: 'user-2', token: '' });
  });

  it('responde 401 quando jwtVerify falha', async () => {
    const request: any = {
      jwtVerify: jest.fn().mockRejectedValue(new Error('invalid')),
      headers: {}, method: 'GET', url: '/x',
      log: { warn: jest.fn() },
    };
    const reply = makeReply();
    await verifyJWT(request, reply);
    expect(request.log.warn).toHaveBeenCalled();
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Unauthorized. Invalid or missing token.' });
  });
});
