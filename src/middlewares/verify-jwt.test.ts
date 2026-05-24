import { verifyJWT } from './verify-jwt';

describe('verifyJWT', () => {
  it('normalizes request.user after jwtVerify succeeds', async () => {
    const request: any = {
      jwtVerify: jest.fn().mockResolvedValue(undefined),
      user: { sub: 'user-1', email: 'u@e.com', planType: 'PRO' },
      headers: { authorization: 'Bearer token-123' },
      log: { warn: jest.fn() },
      method: 'GET',
      url: '/me',
    };
    const reply: any = {};

    await verifyJWT(request, reply);

    expect(request.user).toEqual({
      sub: 'user-1',
      email: 'u@e.com',
      planType: 'PRO',
      token: 'token-123',
    });
  });

  it('returns 401 when jwtVerify throws', async () => {
    const send = jest.fn();
    const status = jest.fn(() => ({ send }));
    const request: any = {
      jwtVerify: jest.fn().mockRejectedValue(new Error('bad token')),
      headers: {},
      log: { warn: jest.fn() },
      method: 'GET',
      url: '/me',
    };
    const reply: any = { status };

    await verifyJWT(request, reply);

    expect(status).toHaveBeenCalledWith(401);
    expect(send).toHaveBeenCalledWith({ message: 'Unauthorized. Invalid or missing token.' });
  });
});
