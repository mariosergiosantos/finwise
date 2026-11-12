import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';

const { publicKey: mockPublicKey, privateKey: mockPrivateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { format: 'jwk' },
  privateKeyEncoding: { format: 'jwk' },
});

jest.mock('../config/env', () => ({
  env: {
    INTERNAL_JWT_PRIVATE_KEY: JSON.stringify(mockPrivateKey),
    INTERNAL_JWT_PUBLIC_KEYS: JSON.stringify({}),
  },
}));

jest.mock('./redis', () => ({ redis: { xadd: jest.fn() } }));

import { NotificationServiceClient, NOTIFICATION_REQUEST_STREAM, resolveEnabledChannels } from './notification-service.client';
import type { InternalNotificationPreferences } from './auth-service.client';

const publisher = { xadd: jest.fn() };

const email = {
  recipient: 'user@test.com',
  templateKey: 'welcome',
  templateData: { displayName: 'Maria' },
  subject: 'Bem-vindo(a) ao FinWise!',
  fallbackBody: 'Ola!',
  idempotencyKey: 'welcome:user-1',
};

function publishedRequest(call = 0) {
  const [stream, id, ...fields] = publisher.xadd.mock.calls[call] as string[];
  const data: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) data[fields[i]] = fields[i + 1];

  return {
    stream,
    id,
    issuer: data.issuer,
    signature: data.signature,
    correlationId: data.correlationId,
    rawPayload: data.payload,
    payload: JSON.parse(data.payload),
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('NotificationServiceClient', () => {
  it('publishes the request to the notification stream instead of calling HTTP', async () => {
    publisher.xadd.mockResolvedValue('1-0');

    await new NotificationServiceClient(publisher, 0).sendTransactionalEmail(email);

    const request = publishedRequest();
    expect(request.stream).toBe(NOTIFICATION_REQUEST_STREAM);
    expect(request.id).toBe('*');
    expect(request.issuer).toBe('core-finance-service');
    expect(request.correlationId).toEqual(expect.any(String));
    expect(request.payload).toEqual({
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Bem-vindo(a) ao FinWise!',
      body: 'Ola!',
      templateKey: 'welcome',
      templateData: { displayName: 'Maria' },
      idempotencyKey: 'welcome:user-1',
    });
  });

  it('signs the stream, issuer and payload with this service private key', async () => {
    publisher.xadd.mockResolvedValue('1-0');

    await new NotificationServiceClient(publisher, 0).sendTransactionalEmail(email);

    const request = publishedRequest();
    const signedInput = `notifications.requests\ncore-finance-service\n${request.rawPayload}`;
    const publicKey = createPublicKey({ key: mockPublicKey, format: 'jwk' });
    expect(verify(null, Buffer.from(signedInput), publicKey, Buffer.from(request.signature, 'base64url'))).toBe(true);
  });

  it('publishes the given channel and recipient instead of always EMAIL', async () => {
    publisher.xadd.mockResolvedValue('1-0');

    await new NotificationServiceClient(publisher, 0).sendToChannel({
      ...email,
      channel: 'SMS',
      recipient: '+5511999999999',
    });

    expect(publishedRequest().payload).toMatchObject({ channel: 'SMS', recipient: '+5511999999999' });
  });

  it('retries the same signed request when publishing fails', async () => {
    publisher.xadd.mockRejectedValueOnce(new Error('redis down')).mockResolvedValueOnce('1-0');

    await new NotificationServiceClient(publisher, 0).sendTransactionalEmail(email);

    expect(publisher.xadd).toHaveBeenCalledTimes(2);
    expect(publisher.xadd.mock.calls[1]).toEqual(publisher.xadd.mock.calls[0]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('logs and does not throw when the request cannot be queued after all attempts', async () => {
    publisher.xadd.mockRejectedValue('redis down');

    await expect(new NotificationServiceClient(publisher, 0).sendTransactionalEmail(email)).resolves.toBeUndefined();

    expect(publisher.xadd).toHaveBeenCalledTimes(3);
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it('reports the error message of the last failure', async () => {
    publisher.xadd.mockRejectedValue(new Error('redis down'));

    await new NotificationServiceClient(publisher, 0).sendTransactionalEmail(email);

    expect(console.error).toHaveBeenCalledWith(expect.any(String), 'redis down');
  });
});

describe('resolveEnabledChannels', () => {
  const basePrefs: InternalNotificationPreferences = {
    phoneNumber: null,
    emailEnabled: true,
    smsEnabled: false,
    whatsappEnabled: false,
    pushEnabled: false,
  };

  it('returns only EMAIL when prefs is null (fail-open)', () => {
    expect(resolveEnabledChannels(null)).toEqual(['EMAIL']);
  });

  it('excludes EMAIL when emailEnabled is false', () => {
    expect(resolveEnabledChannels({ ...basePrefs, emailEnabled: false })).toEqual([]);
  });

  it('excludes SMS when smsEnabled is true but there is no phoneNumber', () => {
    expect(resolveEnabledChannels({ ...basePrefs, smsEnabled: true, phoneNumber: null })).toEqual(['EMAIL']);
  });

  it('includes SMS when smsEnabled is true and there is a phoneNumber', () => {
    expect(
      resolveEnabledChannels({ ...basePrefs, smsEnabled: true, phoneNumber: '+5511999999999' }),
    ).toEqual(['EMAIL', 'SMS']);
  });

  it('excludes WHATSAPP when whatsappEnabled is true but there is no phoneNumber', () => {
    expect(resolveEnabledChannels({ ...basePrefs, whatsappEnabled: true, phoneNumber: null })).toEqual(['EMAIL']);
  });

  it('includes WHATSAPP when whatsappEnabled is true and there is a phoneNumber', () => {
    expect(
      resolveEnabledChannels({ ...basePrefs, whatsappEnabled: true, phoneNumber: '+5511999999999' }),
    ).toEqual(['EMAIL', 'WHATSAPP']);
  });

  it('includes all three channels when everything is enabled with a phoneNumber', () => {
    expect(
      resolveEnabledChannels({
        ...basePrefs,
        smsEnabled: true,
        whatsappEnabled: true,
        phoneNumber: '+5511999999999',
      }),
    ).toEqual(['EMAIL', 'SMS', 'WHATSAPP']);
  });
});
