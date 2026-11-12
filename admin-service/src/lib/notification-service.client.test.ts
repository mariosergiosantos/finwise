jest.mock('../config/env', () => ({
  env: { NOTIFICATION_SERVICE_URL: 'http://notification.test' },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

jest.mock('./logger-instance', () => ({
  getLogContext: jest.fn(() => ({ correlationId: 'corr-1' })),
}));

import { signInternalToken } from './internal-jwt';
import { NotificationServiceClient, notificationServiceClient } from './notification-service.client';

const input = {
  recipient: 'admin@finwise.com',
  templateKey: 'password-reset-code',
  templateData: { code: '123456' },
  subject: 'Assunto',
  fallbackBody: 'Corpo',
  idempotencyKey: 'password-reset:a1:x',
};

beforeEach(() => {
  global.fetch = jest.fn();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('NotificationServiceClient.sendTransactionalEmail', () => {
  it('envia POST /internal/notifications com JWT interno para o notification-service', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 202 });

    await notificationServiceClient.sendTransactionalEmail(input);

    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toBe('http://notification.test/internal/notifications');
    expect(signInternalToken).toHaveBeenCalledWith('notification-service');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
    expect(opts.headers['x-correlation-id']).toBe('corr-1');
    expect(JSON.parse(opts.body)).toEqual({
      channel: 'EMAIL',
      recipient: 'admin@finwise.com',
      subject: 'Assunto',
      body: 'Corpo',
      templateKey: 'password-reset-code',
      templateData: { code: '123456' },
      idempotencyKey: 'password-reset:a1:x',
    });
  });

  it('nao lanca quando o notification-service responde erro', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 500 });

    await expect(new NotificationServiceClient('http://n.test').sendTransactionalEmail(input)).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });

  it('nao lanca quando a rede falha', async () => {
    (global.fetch as jest.Mock).mockRejectedValue('boom');

    await expect(notificationServiceClient.sendTransactionalEmail(input)).resolves.toBeUndefined();
  });
});
