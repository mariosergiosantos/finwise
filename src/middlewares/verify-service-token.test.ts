import { verifyServiceToken } from './verify-service-token';

describe('verifyServiceToken', () => {
  it('accepts a valid service token', async () => {
    const request: any = {
      headers: { 'x-service-token': 'service-token-0123456789' },
      log: { warn: jest.fn() },
    };
    const reply: any = { status: jest.fn().mockReturnThis(), send: jest.fn() };

    await verifyServiceToken(request, reply);

    expect(reply.status).not.toHaveBeenCalled();
  });

  it('accepts a valid service token from repeated headers', async () => {
    const request: any = {
      headers: { 'x-service-token': ['service-token-0123456789'] },
      log: { warn: jest.fn() },
    };
    const reply: any = { status: jest.fn().mockReturnThis(), send: jest.fn() };

    await verifyServiceToken(request, reply);

    expect(reply.status).not.toHaveBeenCalled();
  });

  it('rejects an invalid service token', async () => {
    const request: any = {
      method: 'POST',
      url: '/internal/notifications',
      headers: { 'x-service-token': 'bad' },
      log: { warn: jest.fn() },
    };
    const reply: any = { status: jest.fn().mockReturnThis(), send: jest.fn() };

    await verifyServiceToken(request, reply);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ message: 'Unauthorized service request.' });
  });
});
