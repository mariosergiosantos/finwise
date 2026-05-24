jest.mock('../config/env', () => ({
  env: {
    SERVICE_TOKEN: 'service-token-123',
  },
}));

import { verifyServiceToken } from './verify-service-token';

describe('verifyServiceToken', () => {
  it('accepts the request when the token matches', async () => {
    const request: any = {
      headers: { 'x-service-token': 'service-token-123' },
      log: { warn: jest.fn() },
      method: 'GET',
      url: '/internal/users/1',
    };
    const reply: any = { status: jest.fn() };

    await expect(verifyServiceToken(request, reply)).resolves.toBeUndefined();
  });

  it('returns 401 when the token is missing or invalid', async () => {
    const send = jest.fn();
    const status = jest.fn(() => ({ send }));
    const request: any = {
      headers: { 'x-service-token': 'wrong-token' },
      log: { warn: jest.fn() },
      method: 'GET',
      url: '/internal/users/1',
    };
    const reply: any = { status };

    await verifyServiceToken(request, reply);

    expect(status).toHaveBeenCalledWith(401);
    expect(send).toHaveBeenCalledWith({ message: 'Unauthorized service request.' });
  });
});
