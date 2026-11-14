import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type Redis from 'ioredis';
import { resetIntegrationState, startIntegrationRuntime, stopIntegrationRuntime } from './helpers/runtime';
import { internalServiceHeader } from './helpers/auth';

let app: FastifyInstance;
let prisma: PrismaClient;
let redis: Redis;

beforeAll(async () => {
  ({ app, prisma, redis } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationState(prisma, redis);
});

const fromAuth = internalServiceHeader('auth-service');

async function seedNotification(recipient: string, subject: string, channel: 'EMAIL' | 'SMS' = 'EMAIL') {
  const notification = await prisma.notification.create({
    data: { channel, recipient, subject, body: `Corpo para ${recipient}`, status: 'SENT' },
  });
  await prisma.notificationDeliveryAttempt.create({
    data: { notificationId: notification.id, provider: 'smtp', status: 'SENT', attemptNumber: 1 },
  });
  return notification;
}

describe('Jornada LGPD: exportar e eliminar as notificacoes de uma pessoa', () => {
  it('exporta so o que foi enviado aos destinatarios informados (e-mail e telefone)', async () => {
    await seedNotification('ana@teste.com', 'Bem-vinda');
    await seedNotification('+5511999999999', 'Aviso', 'SMS');
    await seedNotification('outra@teste.com', 'Nao e dela');

    const res = await app.inject({
      method: 'POST',
      url: '/internal/subject-data/export',
      headers: fromAuth,
      payload: { recipients: ['ana@teste.com', '+5511999999999'] },
    });

    expect(res.statusCode).toBe(200);
    const { service, data } = res.json();
    expect(service).toBe('notification-service');
    expect(data.notifications.map((n: { subject: string }) => n.subject).sort()).toEqual(['Aviso', 'Bem-vinda']);
    expect(data.notifications[0].deliveryAttempts).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('outra@teste.com');
  });

  it('elimina as dele (com as tentativas de entrega), preserva as de outra pessoa e pode ser repetida', async () => {
    await seedNotification('ana@teste.com', 'Bem-vinda');
    await seedNotification('+5511999999999', 'Aviso', 'SMS');
    await seedNotification('outra@teste.com', 'Nao e dela');

    const res = await app.inject({
      method: 'POST',
      url: '/internal/subject-data/purge',
      headers: fromAuth,
      payload: { recipients: ['ana@teste.com', '+5511999999999'] },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().deleted).toEqual({ notifications: 2 });
    expect(await prisma.notification.count({ where: { recipient: { in: ['ana@teste.com', '+5511999999999'] } } })).toBe(0);
    expect(await prisma.notification.count({ where: { recipient: 'outra@teste.com' } })).toBe(1);
    expect(await prisma.notificationDeliveryAttempt.count()).toBe(1); // so a da outra pessoa

    const again = await app.inject({
      method: 'POST', url: '/internal/subject-data/purge', headers: fromAuth, payload: { recipients: ['ana@teste.com'] },
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().deleted).toEqual({ notifications: 0 });
  });

  it('so o auth-service pode pedir: sem token 401, outro servico 403, e nada e apagado', async () => {
    await seedNotification('ana@teste.com', 'Bem-vinda');
    const payload = { recipients: ['ana@teste.com'] };

    for (const path of ['export', 'purge']) {
      const url = `/internal/subject-data/${path}`;
      expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(401);
      expect((await app.inject({ method: 'POST', url, payload, headers: internalServiceHeader('billing-service') })).statusCode).toBe(403);
    }
    expect(await prisma.notification.count()).toBe(1);
  });

  it('recusa corpo sem destinatarios ou com destinatarios demais', async () => {
    for (const recipients of [[], ['a@b.com', 'b@b.com', 'c@b.com', 'd@b.com', 'e@b.com', 'f@b.com']]) {
      const res = await app.inject({ method: 'POST', url: '/internal/subject-data/purge', headers: fromAuth, payload: { recipients } });
      expect(res.statusCode).toBe(400);
    }
  });
});
