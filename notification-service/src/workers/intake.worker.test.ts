import { createPrivateKey, sign } from 'node:crypto';

jest.mock('ioredis', () => jest.fn().mockImplementation(() => ({ on: jest.fn() })));
jest.mock('../lib/prisma', () => ({ prisma: {} }));
jest.mock('../lib/redis', () => ({ redis: {} }));

import {
  INTAKE_CONSUMER_GROUP,
  NOTIFICATION_REQUEST_STREAM,
  notificationRequestSigningInput,
  processIntakeMessage,
} from './intake.worker';

// jest.setup.ts usa o mesmo par de teste para todos os emissores.
const privateKey = createPrivateKey({ key: JSON.parse(process.env.INTERNAL_JWT_PRIVATE_KEY!), format: 'jwk' });

function signedFields(issuer: string, body: unknown, overrides: Record<string, string> = {}): string[] {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  const signature = sign(null, Buffer.from(notificationRequestSigningInput(issuer, payload)), privateKey)
    .toString('base64url');
  const data = { issuer, payload, signature, correlationId: 'corr-1', ...overrides };

  return Object.entries(data).flat();
}

const validBody = {
  channel: 'EMAIL',
  recipient: 'user@test.com',
  subject: 'Bem-vindo(a)',
  body: 'Ola!',
  templateKey: 'welcome',
  idempotencyKey: 'welcome:user-1',
};

describe('intake worker', () => {
  const redisClient = { xack: jest.fn(), xdel: jest.fn() };
  const service = { createNotification: jest.fn() };
  const deps = { redisClient, service };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  function expectSettled(messageId: string) {
    expect(redisClient.xack).toHaveBeenCalledWith(NOTIFICATION_REQUEST_STREAM, INTAKE_CONSUMER_GROUP, messageId);
    expect(redisClient.xdel).toHaveBeenCalledWith(NOTIFICATION_REQUEST_STREAM, messageId);
  }

  it('creates the notification from a signed request and removes it from the stream', async () => {
    await processIntakeMessage('1-0', signedFields('auth-service', validBody), deps);

    expect(service.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: 'user@test.com', idempotencyKey: 'welcome:user-1' }),
      { requeueIfUndelivered: false },
    );
    expectSettled('1-0');
  });

  it('asks for a requeue of an undelivered notification when the request is a redelivery', async () => {
    await processIntakeMessage('1-0', signedFields('auth-service', validBody, { correlationId: '' }), {
      ...deps,
      redelivered: true,
    });

    expect(service.createNotification).toHaveBeenCalledWith(expect.anything(), { requeueIfUndelivered: true });
  });

  it('keeps the request pending when the notification cannot be stored', async () => {
    service.createNotification.mockRejectedValue(new Error('db down'));

    await expect(processIntakeMessage('1-0', signedFields('auth-service', validBody), deps)).rejects.toThrow('db down');

    expect(redisClient.xack).not.toHaveBeenCalled();
    expect(redisClient.xdel).not.toHaveBeenCalled();
  });

  it('discards a request missing required fields', async () => {
    await processIntakeMessage('2-0', ['issuer', 'auth-service'], deps);

    expect(service.createNotification).not.toHaveBeenCalled();
    expectSettled('2-0');
  });

  it('discards a request whose payload was changed after signing', async () => {
    const fields = signedFields('auth-service', validBody, {
      payload: JSON.stringify({ ...validBody, recipient: 'attacker@test.com' }),
    });

    await processIntakeMessage('3-0', fields, deps);

    expect(service.createNotification).not.toHaveBeenCalled();
    expectSettled('3-0');
  });

  it('discards a validly signed request from a service that is not an allowed sender', async () => {
    await processIntakeMessage('4-0', signedFields('wealth-service', validBody), deps);

    expect(service.createNotification).not.toHaveBeenCalled();
    expectSettled('4-0');
  });

  it('discards a request from an unknown issuer or with an unusable signature', async () => {
    await processIntakeMessage('5-0', signedFields('unknown-service', validBody), deps);
    await processIntakeMessage('6-0', signedFields('auth-service', validBody, { signature: 'x' }), deps);

    expect(service.createNotification).not.toHaveBeenCalled();
    expectSettled('5-0');
    expectSettled('6-0');
  });

  it('discards a signed request that fails the notification schema', async () => {
    await processIntakeMessage('7-0', signedFields('auth-service', { ...validBody, subject: undefined }), deps);
    await processIntakeMessage('8-0', signedFields('auth-service', 'not-json'), deps);

    expect(service.createNotification).not.toHaveBeenCalled();
    expectSettled('7-0');
    expectSettled('8-0');
  });
});
