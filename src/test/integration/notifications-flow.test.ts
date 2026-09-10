import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type Redis from 'ioredis';
import {
  resetIntegrationState,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { internalServiceHeader } from './helpers/auth';

let app: FastifyInstance;
let prisma: PrismaClient;
let redis: Redis;
let processDeliveryMessage: typeof import('../../workers/delivery.worker').processDeliveryMessage;

const NOTIFICATION_DELIVERY_STREAM = 'notifications.delivery_requests';

beforeAll(async () => {
  ({ app, prisma, redis } = await startIntegrationRuntime());
  ({ processDeliveryMessage } = await import('../../workers/delivery.worker'));
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationState(prisma, redis);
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

async function getMailpitMessages() {
  const response = await fetch(`${process.env.MAILPIT_API_URL}/api/v1/messages`);
  expect(response.ok).toBe(true);
  return response.json() as Promise<{ total: number; messages: Array<{ To: Array<{ Address: string }>; Subject: string }> }>;
}

describe('Notification integration flow', () => {
  it('queues an e-mail through the real app, stores it, sends via real SMTP and persists SENT status', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: internalServiceHeader('core-finance-service'),
      payload: {
        channel: 'EMAIL',
        recipient: 'integration@finwise.test',
        subject: 'Integration notification',
        body: 'Mensagem de integracao real.',
        idempotencyKey: 'integration-email-1',
        metadata: { source: 'integration-test' },
      },
    });

    expect(createResponse.statusCode).toBe(202);
    const { notificationId, status } = createResponse.json();
    expect(status).toBe('QUEUED');

    const queuedNotification = await prisma.notification.findUnique({
      where: { id: notificationId },
    });
    expect(queuedNotification).toMatchObject({
      id: notificationId,
      channel: 'EMAIL',
      recipient: 'integration@finwise.test',
      status: 'QUEUED',
      attempts: 0,
    });

    const [messageId, fields] = await readFirstDeliveryMessage();
    expect(fields).toEqual(expect.arrayContaining(['notificationId', notificationId]));

    await createConsumerGroup();
    await processDeliveryMessage(messageId, fields, {
      db: prisma as any,
      redisClient: redis as any,
    });

    const sentNotification = await prisma.notification.findUnique({
      where: { id: notificationId },
      include: { deliveryAttempts: true },
    });
    expect(sentNotification).toMatchObject({
      status: 'SENT',
      attempts: 1,
      lastError: null,
    });
    expect(sentNotification?.sentAt).toBeInstanceOf(Date);
    expect(sentNotification?.deliveryAttempts).toHaveLength(1);
    expect(sentNotification?.deliveryAttempts[0]).toMatchObject({
      provider: 'smtp',
      status: 'SENT',
      attemptNumber: 1,
    });

    const statusResponse = await app.inject({
      method: 'GET',
      url: `/internal/notifications/${notificationId}`,
      headers: internalServiceHeader('core-finance-service'),
    });
    expect(statusResponse.statusCode).toBe(200);
    expect(statusResponse.json()).toMatchObject({
      id: notificationId,
      status: 'SENT',
      attempts: 1,
    });

    const mailpit = await getMailpitMessages();
    expect(mailpit.total).toBeGreaterThanOrEqual(1);
    expect(mailpit.messages[0]).toMatchObject({
      Subject: 'Integration notification',
    });
    expect(mailpit.messages[0].To[0].Address).toBe('integration@finwise.test');
  });

  it('uses idempotency with the real database and does not enqueue duplicates', async () => {
    const payload = {
      channel: 'EMAIL',
      recipient: 'duplicate@finwise.test',
      subject: 'Duplicate',
      body: 'Same request',
      idempotencyKey: 'same-integration-request',
    };

    const first = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: internalServiceHeader('core-finance-service'),
      payload,
    });
    const second = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: internalServiceHeader('core-finance-service'),
      payload,
    });

    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(202);
    expect(second.json().notificationId).toBe(first.json().notificationId);

    await expect(prisma.notification.count()).resolves.toBe(1);
    const streamLength = await redis.xlen(NOTIFICATION_DELIVERY_STREAM);
    expect(streamLength).toBe(1);
  });

  it('renders a registered templateKey into real HTML delivered via SMTP', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/internal/notifications',
      headers: internalServiceHeader('core-finance-service'),
      payload: {
        channel: 'EMAIL',
        recipient: 'welcome@finwise.test',
        subject: 'Ignored, template subject wins',
        body: 'Ignored, template text wins',
        templateKey: 'welcome',
        templateData: { displayName: 'Maria', email: 'welcome@finwise.test' },
        idempotencyKey: 'integration-template-welcome',
      },
    });

    expect(createResponse.statusCode).toBe(202);
    const { notificationId } = createResponse.json();

    const [messageId, fields] = await readFirstDeliveryMessage();
    await createConsumerGroup();
    await processDeliveryMessage(messageId, fields, {
      db: prisma as any,
      redisClient: redis as any,
    });

    const sentNotification = await prisma.notification.findUnique({ where: { id: notificationId } });
    expect(sentNotification).toMatchObject({ status: 'SENT' });

    const mailpit = await getMailpitMessages();
    const delivered = mailpit.messages.find((m) => m.To[0].Address === 'welcome@finwise.test');
    expect(delivered).toMatchObject({ Subject: 'Bem-vindo(a) ao FinWise!' });

    const messageDetail = await fetch(`${process.env.MAILPIT_API_URL}/api/v1/message/${(delivered as any).ID}`);
    const detail = await messageDetail.json() as { HTML: string; Text: string };
    expect(detail.HTML).toContain('Maria');
    expect(detail.Text).toContain('Maria');
  });
});
