jest.mock('../config/env', () => ({
  env: { NOTIFICATION_SERVICE_URL: 'http://notification.test' },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { NotificationServiceClient } from './notification-service.client';

beforeEach(() => {
  global.fetch = jest.fn();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('NotificationServiceClient.sendTransactionalEmail', () => {
  it('calls the notification-service with the expected payload and headers', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 202 });

    const client = new NotificationServiceClient('http://notification.test');
    await client.sendTransactionalEmail({
      recipient: 'user@test.com',
      templateKey: 'welcome',
      templateData: { displayName: 'Maria' },
      subject: 'Bem-vindo(a) ao FinWise!',
      fallbackBody: 'Ola!',
      idempotencyKey: 'welcome:user-1',
    });

    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toContain('/internal/notifications');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
    expect(opts.headers['x-correlation-id']).toEqual(expect.any(String));
    const body = JSON.parse(opts.body);
    expect(body).toMatchObject({
      channel: 'EMAIL',
      recipient: 'user@test.com',
      templateKey: 'welcome',
      templateData: { displayName: 'Maria' },
      idempotencyKey: 'welcome:user-1',
    });
  });

  it('swallows a non-ok response instead of throwing', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 500 });

    const client = new NotificationServiceClient('http://notification.test');
    await expect(
      client.sendTransactionalEmail({
        recipient: 'user@test.com',
        templateKey: 'welcome',
        templateData: {},
        subject: 'Subject',
        fallbackBody: 'Body',
        idempotencyKey: 'key-1',
      }),
    ).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });

  it('swallows a network error instead of throwing', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error('network down'));

    const client = new NotificationServiceClient('http://notification.test');
    await expect(
      client.sendTransactionalEmail({
        recipient: 'user@test.com',
        templateKey: 'welcome',
        templateData: {},
        subject: 'Subject',
        fallbackBody: 'Body',
        idempotencyKey: 'key-1',
      }),
    ).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });
});
