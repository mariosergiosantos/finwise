jest.mock('../config/env', () => ({
  env: {
    SERVICE_TOKEN: 'service-token-0123456789',
  },
}));

import { verifyServiceToken } from './verify-service-token';

describe('verifyServiceToken', () => {
  it('allows the request when the token matches', async () => {
    const reply = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
    };

    await verifyServiceToken({
      headers: { 'x-service-token': 'service-token-0123456789' },
      log: { warn: jest.fn() },
    } as any, reply as any);

    expect(reply.status).not.toHaveBeenCalled();
  });

  it('rejects the request when the token is invalid', async () => {
    const reply = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
    };
    const request = {
      headers: { 'x-service-token': 'invalid' },
      log: { warn: jest.fn() },
      method: 'GET',
      url: '/internal/subscriptions/user/features',
    };

    await verifyServiceToken(request as any, reply as any);

    expect(request.log.warn).toHaveBeenCalled();
    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Unauthorized service request.' });
  });

  it('aceita token quando o header chega como array', async () => {
    const reply = {
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
    };

    await verifyServiceToken({
      headers: { 'x-service-token': ['service-token-0123456789'] },
      log: { warn: jest.fn() },
    } as any, reply as any);

    expect(reply.status).not.toHaveBeenCalled();
  });
});
