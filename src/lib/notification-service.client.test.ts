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
      templateKey: 'plan-changed',
      templateData: { previousPlanName: 'Free', newPlanName: 'Pro' },
      subject: 'Seu plano FinWise foi atualizado para Pro',
      fallbackBody: 'Seu plano mudou.',
      idempotencyKey: 'plan-changed:user-1:PRO:2026-09-10T10:00',
    });

    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toContain('/internal/notifications');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
    const body = JSON.parse(opts.body);
    expect(body).toMatchObject({
      channel: 'EMAIL',
      recipient: 'user@test.com',
      templateKey: 'plan-changed',
    });
  });

  it('swallows a non-ok response instead of throwing', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 500 });

    const client = new NotificationServiceClient('http://notification.test');
    await expect(
      client.sendTransactionalEmail({
        recipient: 'user@test.com',
        templateKey: 'trial-started',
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
        templateKey: 'trial-started',
        templateData: {},
        subject: 'Subject',
        fallbackBody: 'Body',
        idempotencyKey: 'key-1',
      }),
    ).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });
});
