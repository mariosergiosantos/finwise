import { createPrivateKey, sign } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type Redis from 'ioredis';
import { resetIntegrationState, startIntegrationRuntime, stopIntegrationRuntime } from './helpers/runtime';

/**
 * Caminho principal de entrada: os servicos produtores publicam em
 * `notifications.requests` (em vez de chamar POST /internal/notifications) e o
 * worker de intake grava a notificacao e a encaminha para a fila de entrega.
 * Roda contra Postgres, Redis e Mailpit reais.
 */

let prisma: PrismaClient;
let redis: Redis;
let intake: typeof import('../../workers/intake.worker');
let consumer: typeof import('../../workers/stream-consumer');
let processDeliveryMessage: typeof import('../../workers/delivery.worker').processDeliveryMessage;

const NOTIFICATION_DELIVERY_STREAM = 'notifications.delivery_requests';
const silentLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };

// Mesmo par de teste confiado por INTERNAL_JWT_PUBLIC_KEYS em .env.integration.
const testPrivateKey = createPrivateKey({ key: JSON.parse(process.env.INTERNAL_JWT_PRIVATE_KEY!), format: 'jwk' });

beforeAll(async () => {
  ({ prisma, redis } = await startIntegrationRuntime());
  intake = await import('../../workers/intake.worker');
  consumer = await import('../../workers/stream-consumer');
  ({ processDeliveryMessage } = await import('../../workers/delivery.worker'));
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationState(prisma, redis);
});

/** Publica um pedido exatamente como o NotificationServiceClient dos produtores. */
async function publishRequest(issuer: string, body: Record<string, unknown>, signatureOverride?: string) {
  const payload = JSON.stringify(body);
  const signature =
    signatureOverride ??
    sign(null, Buffer.from(intake.notificationRequestSigningInput(issuer, payload)), testPrivateKey).toString('base64url');

  await redis.xadd(
    intake.NOTIFICATION_REQUEST_STREAM, '*',
    'issuer', issuer,
    'payload', payload,
    'signature', signature,
    'correlationId', 'integration-correlation',
  );
}

function intakeOptions(consumerName = 'intake-integration', claimMinIdleMs = 60_000) {
  return {
    redis: redis as any,
    stream: intake.NOTIFICATION_REQUEST_STREAM,
    group: intake.INTAKE_CONSUMER_GROUP,
    consumer: consumerName,
    claimMinIdleMs,
    blockMs: 100,
    logger: silentLogger,
    handler: (messageId: string, fields: string[], meta: { redelivered: boolean }) =>
      intake.processIntakeMessage(messageId, fields, { redisClient: redis as any, redelivered: meta.redelivered }),
  };
}

async function deliverAllQueued() {
  const deliveryOptions = {
    redis: redis as any,
    stream: NOTIFICATION_DELIVERY_STREAM,
    group: 'notification-service-delivery',
    consumer: 'delivery-integration',
    claimMinIdleMs: 60_000,
    blockMs: 100,
    logger: silentLogger,
    handler: (messageId: string, fields: string[]) =>
      processDeliveryMessage(messageId, fields, { db: prisma as any, redisClient: redis as any }),
  };
  await consumer.ensureConsumerGroup(deliveryOptions);
  await consumer.dispatchMessages(await consumer.readNewMessages(deliveryOptions), false, deliveryOptions);
}

async function mailpitMessageTo(address: string) {
  const response = await fetch(`${process.env.MAILPIT_API_URL}/api/v1/messages`);
  const { messages } = (await response.json()) as { messages: Array<{ To: Array<{ Address: string }>; Subject: string }> };
  return messages.find((message) => message.To[0].Address === address);
}

const welcomeRequest = {
  channel: 'EMAIL',
  recipient: 'intake@finwise.test',
  subject: 'Bem-vindo(a) ao FinWise!',
  body: 'Ola!',
  templateKey: 'welcome',
  templateData: { displayName: 'Maria', email: 'intake@finwise.test' },
  idempotencyKey: 'intake-welcome-1',
};

describe('Notification intake stream', () => {
  it('delivers a signed request published before the consumer group existed, end to end via SMTP', async () => {
    // Publicado antes do primeiro boot do worker: o grupo precisa nascer em `0`, nao em `$`.
    await publishRequest('auth-service', welcomeRequest);

    const options = intakeOptions();
    await consumer.ensureConsumerGroup(options);
    const messages = await consumer.readNewMessages(options);
    expect(messages).toHaveLength(1);
    await consumer.dispatchMessages(messages, false, options);

    const notification = await prisma.notification.findUnique({ where: { idempotencyKey: 'intake-welcome-1' } });
    expect(notification).toMatchObject({ channel: 'EMAIL', recipient: 'intake@finwise.test', status: 'QUEUED' });
    // Pedido confirmado sai do stream de entrada.
    await expect(redis.xlen(intake.NOTIFICATION_REQUEST_STREAM)).resolves.toBe(0);

    await deliverAllQueued();

    await expect(prisma.notification.findUnique({ where: { id: notification!.id } })).resolves.toMatchObject({
      status: 'SENT',
      attempts: 1,
    });
    await expect(mailpitMessageTo('intake@finwise.test')).resolves.toMatchObject({ Subject: 'Bem-vindo(a) ao FinWise!' });
  });

  it('discards a request whose signature does not match, without storing anything', async () => {
    await publishRequest('auth-service', { ...welcomeRequest, recipient: 'forged@finwise.test' }, 'AAAA');

    const options = intakeOptions();
    await consumer.ensureConsumerGroup(options);
    await consumer.dispatchMessages(await consumer.readNewMessages(options), false, options);

    await expect(prisma.notification.count()).resolves.toBe(0);
    await expect(redis.xlen(intake.NOTIFICATION_REQUEST_STREAM)).resolves.toBe(0);
    await expect(redis.xlen(NOTIFICATION_DELIVERY_STREAM)).resolves.toBe(0);
  });

  it('reclaims a request read by a consumer that died before acknowledging it', async () => {
    await publishRequest('billing-service', { ...welcomeRequest, idempotencyKey: 'intake-reclaim-1' });

    // Consumidor A le o pedido e "morre" sem processar nem confirmar.
    const crashed = intakeOptions('intake-crashed');
    await consumer.ensureConsumerGroup(crashed);
    await expect(consumer.readNewMessages(crashed)).resolves.toHaveLength(1);
    await expect(prisma.notification.count()).resolves.toBe(0);

    // Consumidor B reassume o pendente (idle minimo zerado para o teste) e entrega.
    const survivor = intakeOptions('intake-survivor', 0);
    const reclaimed = await consumer.claimStaleMessages(survivor);
    expect(reclaimed).toHaveLength(1);
    await consumer.dispatchMessages(reclaimed, true, survivor);

    await expect(prisma.notification.findUnique({ where: { idempotencyKey: 'intake-reclaim-1' } })).resolves.toMatchObject({
      status: 'QUEUED',
    });
    const pending = (await redis.xpending(intake.NOTIFICATION_REQUEST_STREAM, intake.INTAKE_CONSUMER_GROUP)) as [number];
    expect(pending[0]).toBe(0);

    await deliverAllQueued();
    await expect(prisma.notification.findUnique({ where: { idempotencyKey: 'intake-reclaim-1' } })).resolves.toMatchObject({
      status: 'SENT',
    });
  });
});
