jest.mock('../lib/token-revocation', () => ({
  isUserRevoked: jest.fn(),
}));

import { verifyJWT } from './verify-jwt';
import { isUserRevoked } from '../lib/token-revocation';

describe('verifyJWT', () => {
  beforeEach(() => {
    (isUserRevoked as jest.Mock).mockReset().mockResolvedValue(false);
  });

  it('should normalize the JWT payload to request.user.sub', async () => {
    const request: any = {
      user: { id: 'user-1' },
      headers: { authorization: 'Bearer token-123' },
      method: 'GET',
      url: '/investments',
      log: { warn: jest.fn() },
      jwtVerify: jest.fn().mockResolvedValue(undefined),
    };
    const reply: any = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };

    await verifyJWT(request, reply);

    expect(request.jwtVerify).toHaveBeenCalled();
    expect(request.user).toEqual({ sub: 'user-1', token: 'token-123' });
    expect(reply.status).not.toHaveBeenCalled();
  });

  it('should return 401 when the account was revoked (soft-delete)', async () => {
    (isUserRevoked as jest.Mock).mockResolvedValue(true);
    const request: any = {
      user: { id: 'user-deleted' },
      headers: { authorization: 'Bearer token-123' },
      method: 'GET',
      url: '/investments',
      log: { warn: jest.fn() },
      jwtVerify: jest.fn().mockResolvedValue(undefined),
    };
    const reply: any = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };

    await verifyJWT(request, reply);

    expect(isUserRevoked).toHaveBeenCalledWith('user-deleted');
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({
      message: 'Unauthorized. Invalid or missing token.',
    });
  });

  it('should return 401 when jwt verification fails', async () => {
    const request: any = {
      headers: {},
      method: 'GET',
      url: '/investments',
      log: { warn: jest.fn() },
      jwtVerify: jest.fn().mockRejectedValue(new Error('invalid token')),
    };
    const reply: any = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };

    await verifyJWT(request, reply);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({
      message: 'Unauthorized. Invalid or missing token.',
    });
    expect(request.log.warn).toHaveBeenCalled();
  });

  it('should fallback to sub and empty token when authorization header is missing', async () => {
    const request: any = {
      user: { sub: 'user-2' },
      headers: {},
      method: 'GET',
      url: '/financings',
      log: { warn: jest.fn() },
      jwtVerify: jest.fn().mockResolvedValue(undefined),
    };
    const reply: any = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    };

    await verifyJWT(request, reply);

    expect(request.user).toEqual({ sub: 'user-2', token: '' });
  });
});
