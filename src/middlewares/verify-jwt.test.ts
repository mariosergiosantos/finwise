import { verifyJWT } from './verify-jwt';

function makeReply() {
  const reply: any = {};
  reply.status = jest.fn(() => reply);
  reply.send = jest.fn(() => reply);
  return reply;
}

describe('verifyJWT', () => {
  it('normaliza request.user com sub (id) e token do header', async () => {
    const request: any = {
      jwtVerify: jest.fn().mockResolvedValue(undefined),
      user: { id: 'user-1' },
      headers: { authorization: 'Bearer abc.def' },
      log: { warn: jest.fn() },
    };
    await verifyJWT(request, makeReply());
    expect(request.user).toEqual({ sub: 'user-1', token: 'abc.def' });
  });

  it('usa sub do token e token vazio quando sem header', async () => {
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
    const request: any = { jwtVerify: jest.fn().mockRejectedValue(new Error('bad')), headers: {}, method: 'GET', url: '/x', log: { warn: jest.fn() } };
    const reply = makeReply();
    await verifyJWT(request, reply);
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(request.log.warn).toHaveBeenCalled();
  });
});
