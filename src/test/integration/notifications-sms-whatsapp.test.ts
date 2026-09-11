import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type Redis from 'ioredis';
import {
  resetIntegrationState,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { internalServiceHeader } from './helpers/auth';
import {
  findTwilioMessageRequests,
  resetWiremock,
  stubTwilioMessageAccept,
  stubTwilioMessageFailure,
} from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;
let redis: Redis;
let processDeliveryMessage: typeof import('../../workers/delivery.worker').processDeliveryMessage;

const NOTIFICATION_DELIVERY_STREAM = 'notifications.delivery_requests';
const WIREMOCK_URL = process.env.TWILIO_API_BASE_URL ?? 'http://localhost:8088';

beforeAll(async () => {
  ({ app, prisma, redis } = await startIntegrationRuntime());
  ({ processDeliveryMessage } = await import('../../workers/delivery.worker'));
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationState(prisma, redis);
  await resetWiremock(WIREMOCK_URL);
});

async function readFirstDeliveryMessage(): Promise<[string, string[]]> {
  const response = await redis.xread(
    'COUNT',
    1,
    'STREAMS',
    NOTIFICATION_DELIVERY_STREAM,
    '0-0',
  ) as Array<[string, Array<[string, string[]]>]> | null;

  expect(response).toBeTruthy();
  const messages = response![0][1];
  expect(messages).toHaveLength(1);
  return messages[0];
}

async function createConsumerGroup(): Promise<void> {
  try {
    await redis.xgroup('CREATE', NOTIFICATION_DELIVERY_STREAM, 'notification-service-delivery', '0', 'MKSTREAM');
  } catch (err: any) {
    if (!err.message?.includes('BUSYGROUP')) {
      throw err;
    }
  }
}

describe('Notification integration flow — SMS/WhatsApp via Twilio (WireMock)', () => {
  it('queues an SMS, sends via the real Twilio HTTP client (WireMock) and persists SENT status', async () => {
    await stubTwilioMessageAccept(WIREMOCK_URL, { sid: 'SMxxxxxxxxintegration', status: 'queued' });

    const createResponse = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: internalServiceHeader('core-finance-service'),
      payload: {
        channel: 'SMS',
        recipient: '+5511988887777',
        body: 'Mensagem de integracao SMS.',
        idempotencyKey: 'integration-sms-1',
      },
    });

    expect(createResponse.statusCode).toBe(202);
    const { notificationId, status } = createResponse.json();
    expect(status).toBe('QUEUED');

    const [messageId, fields] = await readFirstDeliveryMessage();
    await createConsumerGroup();
    await processDeliveryMessage(messageId, fields, {
      db: prisma as any,
      redisClient: redis as any,
    });

    const sentNotification = await prisma.notification.findUnique({
      where: { id: notificationId },
      include: { deliveryAttempts: true },
    });
    expect(sentNotification).toMatchObject({ status: 'SENT', attempts: 1, lastError: null });
    expect(sentNotification?.deliveryAttempts[0]).toMatchObject({
      provider: 'twilio-sms',
      status: 'SENT',
      attemptNumber: 1,
    });

    const requests = await findTwilioMessageRequests(WIREMOCK_URL);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toEqual({
      to: '+5511988887777',
      from: process.env.TWILIO_SMS_FROM,
      body: 'Mensagem de integracao SMS.',
    });
  });

  it('queues a WhatsApp notification, sends via the real Twilio HTTP client (WireMock) and persists SENT status', async () => {
    await stubTwilioMessageAccept(WIREMOCK_URL, { sid: 'WAxxxxxxxxintegration', status: 'queued' });

    const createResponse = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: internalServiceHeader('core-finance-service'),
      payload: {
        channel: 'WHATSAPP',
        recipient: '+5511988887777',
        body: 'Mensagem de integracao WhatsApp.',
        idempotencyKey: 'integration-whatsapp-1',
      },
    });

    expect(createResponse.statusCode).toBe(202);
    const { notificationId, status } = createResponse.json();
    expect(status).toBe('QUEUED');

    const [messageId, fields] = await readFirstDeliveryMessage();
    await createConsumerGroup();
    await processDeliveryMessage(messageId, fields, {
      db: prisma as any,
      redisClient: redis as any,
    });

    const sentNotification = await prisma.notification.findUnique({
      where: { id: notificationId },
      include: { deliveryAttempts: true },
    });
    expect(sentNotification).toMatchObject({ status: 'SENT', attempts: 1, lastError: null });
    expect(sentNotification?.deliveryAttempts[0]).toMatchObject({
      provider: 'twilio-whatsapp',
      status: 'SENT',
      attemptNumber: 1,
    });

    const requests = await findTwilioMessageRequests(WIREMOCK_URL);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toEqual({
      to: 'whatsapp:+5511988887777',
      from: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
      body: 'Mensagem de integracao WhatsApp.',
    });
  });

  it('marks the notification FAILED (until max attempts) when Twilio returns an error', async () => {
    await stubTwilioMessageFailure(WIREMOCK_URL, 400);

    const createResponse = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: internalServiceHeader('core-finance-service'),
      payload: {
        channel: 'SMS',
        recipient: '+5511988887777',
        body: 'Mensagem que vai falhar.',
        idempotencyKey: 'integration-sms-failure-1',
      },
    });

    expect(createResponse.statusCode).toBe(202);
    const { notificationId } = createResponse.json();

    const [messageId, fields] = await readFirstDeliveryMessage();
    await createConsumerGroup();
    await processDeliveryMessage(messageId, fields, {
      db: prisma as any,
      redisClient: redis as any,
      maxAttempts: 1,
    });

    const failedNotification = await prisma.notification.findUnique({
      where: { id: notificationId },
      include: { deliveryAttempts: true },
    });
    expect(failedNotification).toMatchObject({ status: 'FAILED' });
    expect(failedNotification?.deliveryAttempts[0]).toMatchObject({
      provider: 'twilio-sms',
      status: 'FAILED',
    });
  });
});
