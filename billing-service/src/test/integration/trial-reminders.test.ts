import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { authHeader, makeUser, seedPlans, type FakeUser } from './helpers/auth';
import { stubAuthUserById } from './helpers/wiremock';
import { findNotificationRequests } from './helpers/notification-stream';

let app: FastifyInstance;
let prisma: PrismaClient;

const HOUR_MS = 60 * 60 * 1000;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await seedPlans(prisma);
});

// Import dinâmico: o runtime faz jest.resetModules() e o service precisa do mesmo Prisma do app.
async function runReminders(now?: Date): Promise<number> {
  const { sendTrialEndingReminders } = await import('../../modules/billing/trial-reminder.service');
  return sendTrialEndingReminders(now);
}

async function startTrial(planType: 'PRO' | 'FAMILY' = 'PRO'): Promise<FakeUser> {
  const user = makeUser(app);
  await stubAuthUserById(process.env.AUTH_SERVICE_URL!, {
    id: user.userId,
    email: user.email,
    deletedAt: null,
    purgeScheduledAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const res = await app.inject({
    method: 'POST',
    url: '/subscriptions/trial',
    headers: authHeader(user.token),
    payload: { planType },
  });
  expect(res.statusCode).toBe(201);
  return user;
}

async function setTrialEnd(user: FakeUser, endsAt: Date): Promise<void> {
  await prisma.userSubscription.update({ where: { userId: user.userId }, data: { trialEndsAt: endsAt } });
}

async function reminderEmailsTo(email: string) {
  const requests = await findNotificationRequests();
  return requests.filter((r) => r.recipient === email && r.templateKey === 'trial-ending');
}

describe('Jornada: lembrete de fim do teste grátis', () => {
  it('avisa uma única vez quem tem o teste acabando nas próximas 48h', async () => {
    const user = await startTrial();
    const endsAt = new Date(Date.now() + 24 * HOUR_MS);
    await setTrialEnd(user, endsAt);

    expect(await runReminders()).toBe(1);
    expect(await runReminders()).toBe(0);

    const emails = await reminderEmailsTo(user.email);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({
      channel: 'EMAIL',
      templateKey: 'trial-ending',
      templateData: { trialEndsAt: endsAt.toISOString(), planName: 'Pro' },
      idempotencyKey: `trial-ending:${user.userId}:${endsAt.toISOString()}:EMAIL`,
    });

    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub?.trialEndingNotifiedAt).toBeInstanceOf(Date);
  });

  it('usa o nome do Família no teste do Família', async () => {
    const user = await startTrial('FAMILY');
    await setTrialEnd(user, new Date(Date.now() + 12 * HOUR_MS));

    await runReminders();

    const [email] = await reminderEmailsTo(user.email);
    expect(email.templateData).toMatchObject({ planName: 'Família' });
  });

  it('não avisa quem ainda tem mais de 48h, nem teste já vencido', async () => {
    const early = await startTrial();
    await setTrialEnd(early, new Date(Date.now() + 5 * 24 * HOUR_MS));
    const expired = await startTrial();
    await setTrialEnd(expired, new Date(Date.now() - HOUR_MS));

    expect(await runReminders()).toBe(0);
    expect(await reminderEmailsTo(early.email)).toHaveLength(0);
    expect(await reminderEmailsTo(expired.email)).toHaveLength(0);
  });

  it('não avisa quem já assinou durante o teste', async () => {
    const user = await startTrial();
    await prisma.userSubscription.update({
      where: { userId: user.userId },
      data: { status: 'ACTIVE', trialEndsAt: new Date(Date.now() + 24 * HOUR_MS) },
    });

    expect(await runReminders()).toBe(0);
  });

  it('o mesmo teste entra no aviso quando a janela chega', async () => {
    const user = await startTrial();
    const endsAt = new Date(Date.now() + 72 * HOUR_MS);
    await setTrialEnd(user, endsAt);

    expect(await runReminders()).toBe(0);
    expect(await runReminders(new Date(endsAt.getTime() - 47 * HOUR_MS))).toBe(1);
  });
});
