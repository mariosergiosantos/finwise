import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { authHeader, makeUser, seedPlans } from './helpers/auth';
import { findWiremockRequests, stubAuthNotificationPreferences, stubAuthUserById } from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

describe('Jornada usuário: planos públicos', () => {
  it('lista apenas planos ativos com features', async () => {
    await seedPlans(prisma);
    await prisma.plan.update({ where: { type: 'FAMILY' }, data: { isActive: false } });

    const res = await app.inject({ method: 'GET', url: '/plans' });
    expect(res.statusCode).toBe(200);
    const plans = res.json();
    const types = plans.map((p: { type: string }) => p.type);
    expect(types).toEqual(expect.arrayContaining(['FREE', 'PRO']));
    expect(types).not.toContain('FAMILY');
    expect(plans[0]).toHaveProperty('features');
  });
});

describe('Jornada usuário: assinatura atual', () => {
  it('retorna fallback FREE para usuário sem assinatura', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    const res = await app.inject({
      method: 'GET',
      url: '/subscriptions/me',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ planType: 'FREE', effectivePlanType: 'FREE', status: 'ACTIVE' });
  });

  it('exige autenticação (401 sem token)', async () => {
    const res = await app.inject({ method: 'GET', url: '/subscriptions/me' });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada usuário: troca de plano', () => {
  it('troca para PRO e reflete em /subscriptions/me e no banco', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    const change = await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'PRO' },
    });
    expect(change.statusCode).toBe(200);
    expect(change.json()).toMatchObject({ planType: 'PRO', status: 'ACTIVE' });

    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub).not.toBeNull();

    const me = await app.inject({
      method: 'GET',
      url: '/subscriptions/me',
      headers: authHeader(user.token),
    });
    expect(me.json().planType).toBe('PRO');
  });

  it('envia e-mail de plan-changed ao trocar de FREE para PRO', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);
    await stubAuthUserById(process.env.AUTH_SERVICE_URL!, {
      id: user.userId,
      email: user.email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'FREE' },
    });

    const change = await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'PRO' },
    });
    expect(change.statusCode).toBe(200);

    const notificationCalls = await findWiremockRequests(
      process.env.NOTIFICATION_SERVICE_URL!,
      '/internal/notifications',
    );
    const planChangedCall = notificationCalls.find(
      (c) => c.request.bodyAsJson?.recipient === user.email && c.request.bodyAsJson?.templateKey === 'plan-changed',
    );
    expect(planChangedCall?.request.bodyAsJson).toMatchObject({
      templateKey: 'plan-changed',
      recipient: user.email,
    });
  });

  it('retorna 404 ao trocar para um plano inexistente/inativo', async () => {
    // só FREE existe; PRO não foi semeado
    await prisma.plan.create({ data: { name: 'Gratuito', type: 'FREE', price: 0 } });
    const user = makeUser(app);

    const res = await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'PRO' },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('Jornada usuário: trial', () => {
  it('ativa trial de 7 dias uma vez e bloqueia a segunda (409)', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);
    await stubAuthUserById(process.env.AUTH_SERVICE_URL!, {
      id: user.userId,
      email: user.email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const first = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(user.token),
    });
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({
      daysLeft: expect.any(Number),
      message: 'Trial de 7 dias do plano Pro ativado com sucesso!',
    });

    const notificationCalls = await findWiremockRequests(
      process.env.NOTIFICATION_SERVICE_URL!,
      '/internal/notifications',
    );
    const trialCall = notificationCalls.find(
      (c) => c.request.bodyAsJson?.recipient === user.email && c.request.bodyAsJson?.templateKey === 'trial-started',
    );
    expect(trialCall?.request.bodyAsJson).toMatchObject({
      templateKey: 'trial-started',
      recipient: user.email,
    });

    const second = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(user.token),
    });
    expect(second.statusCode).toBe(409);

    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub?.hadTrial).toBe(true);
    expect(sub?.status).toBe('TRIAL');
  });

  it('notifica tambem por SMS quando o usuario tem o canal habilitado com telefone', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);
    const phoneNumber = '+5511999999999';
    await stubAuthUserById(process.env.AUTH_SERVICE_URL!, {
      id: user.userId,
      email: user.email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await stubAuthNotificationPreferences(process.env.AUTH_SERVICE_URL!, user.userId, {
      phoneNumber,
      emailEnabled: true,
      smsEnabled: true,
      whatsappEnabled: false,
      pushEnabled: false,
    });

    const activate = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(user.token),
    });
    expect(activate.statusCode).toBe(201);

    const notificationCalls = await findWiremockRequests(
      process.env.NOTIFICATION_SERVICE_URL!,
      '/internal/notifications',
    );
    const smsCall = notificationCalls.find(
      (c) => c.request.bodyAsJson?.channel === 'SMS' && c.request.bodyAsJson?.recipient === phoneNumber,
    );
    expect(smsCall?.request.bodyAsJson).toMatchObject({
      channel: 'SMS',
      recipient: phoneNumber,
      templateKey: 'trial-started',
      idempotencyKey: `trial-started:${user.userId}:SMS`,
    });

    const emailCall = notificationCalls.find(
      (c) => c.request.bodyAsJson?.channel === 'EMAIL' && c.request.bodyAsJson?.recipient === user.email,
    );
    expect(emailCall?.request.bodyAsJson).toMatchObject({
      channel: 'EMAIL',
      templateKey: 'trial-started',
    });
  });

  it('dois pedidos simultâneos de trial de um usuário novo não quebram e criam uma linha só', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    const [a, b] = await Promise.all([
      app.inject({ method: 'POST', url: '/subscriptions/trial', headers: authHeader(user.token) }),
      app.inject({ method: 'POST', url: '/subscriptions/trial', headers: authHeader(user.token) }),
    ]);

    expect([a.statusCode, b.statusCode]).toContain(201);
    expect([201, 409]).toEqual(expect.arrayContaining([a.statusCode, b.statusCode]));
    expect(await prisma.userSubscription.count({ where: { userId: user.userId } })).toBe(1);
  });

  it('ativa o trial do plano Família: TRIAL, efetivo FAMILY, grupo criado e e-mail com o nome do plano', async () => {
    const plans = await seedPlans(prisma);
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
      payload: { planType: 'FAMILY' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().message).toBe('Trial de 7 dias do plano Família ativado com sucesso!');

    const me = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(user.token) });
    expect(me.json()).toMatchObject({
      planType: 'FAMILY',
      effectivePlanType: 'FAMILY',
      status: 'TRIAL',
      hadTrial: true,
      isFamilyOwner: true,
    });

    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub?.planId).toBe(plans.family);
    expect(await prisma.familyGroup.findUnique({ where: { ownerId: user.userId } })).not.toBeNull();

    const notificationCalls = await findWiremockRequests(process.env.NOTIFICATION_SERVICE_URL!, '/internal/notifications');
    const trialCall = notificationCalls.find(
      (c) => c.request.bodyAsJson?.recipient === user.email && c.request.bodyAsJson?.templateKey === 'trial-started',
    );
    expect(trialCall?.request.bodyAsJson).toMatchObject({
      subject: 'Seu trial Família de 7 dias começou',
      templateData: expect.objectContaining({ planName: 'Família' }),
    });
  });

  it('body vazio ({}) continua ativando o trial do Pro', async () => {
    const plans = await seedPlans(prisma);
    const user = makeUser(app);

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(user.token),
      payload: {},
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().message).toBe('Trial de 7 dias do plano Pro ativado com sucesso!');
    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub?.planId).toBe(plans.pro);
  });

  it('planType inválido no trial responde 400 sem criar assinatura', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    for (const planType of ['FREE', 'GOLD']) {
      const res = await app.inject({
        method: 'POST',
        url: '/subscriptions/trial',
        headers: authHeader(user.token),
        payload: { planType },
      });
      expect(res.statusCode).toBe(400);
    }

    expect(await prisma.userSubscription.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('quem já teve o trial Pro não ganha o trial Família (409)', async () => {
    const plans = await seedPlans(prisma);
    const user = makeUser(app);

    const pro = await app.inject({ method: 'POST', url: '/subscriptions/trial', headers: authHeader(user.token) });
    expect(pro.statusCode).toBe(201);

    const family = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(user.token),
      payload: { planType: 'FAMILY' },
    });
    expect(family.statusCode).toBe(409);
    expect(family.json()).toEqual({ message: 'O período de trial já foi utilizado.' });

    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub?.planId).toBe(plans.pro);
  });

  it('quem já paga (vinculado ao gateway) não ganha trial, mesmo nunca tendo usado um (409, I1)', async () => {
    const plans = await seedPlans(prisma);
    const user = makeUser(app);
    const before = await prisma.userSubscription.create({
      data: {
        userId: user.userId,
        planId: plans.pro,
        status: 'ACTIVE',
        hadTrial: false,
        provider: 'stripe',
        providerCustomerId: 'cus_123',
        providerSubscriptionId: 'sub_123',
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/trial',
      headers: authHeader(user.token),
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ message: 'Você já tem um plano pago ativo.' });

    const after = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(after).toMatchObject({
      planId: plans.pro,
      status: 'ACTIVE',
      hadTrial: false,
      providerSubscriptionId: 'sub_123',
    });
    expect(after?.updatedAt).toEqual(before.updatedAt);
  });
});

describe('Jornada usuário: aplicar cupom', () => {
  async function setupActiveCoupon(opts: { code: string; restrictedToUserId?: string }) {
    const plans = await seedPlans(prisma);
    const promotion = await prisma.promotion.create({
      data: {
        name: 'Promo PRO',
        discountType: 'PERCENTAGE',
        discountValue: 50,
        startsAt: new Date(Date.now() - 60_000),
        status: 'ACTIVE',
        isPublic: true,
        createdByAdminId: '00000000-0000-0000-0000-000000000000',
      },
    });
    await prisma.coupon.create({
      data: {
        promotionId: promotion.id,
        code: opts.code,
        restrictedToUserId: opts.restrictedToUserId ?? null,
      },
    });
    return plans;
  }

  it('aplica cupom válido na assinatura e registra resgate', async () => {
    await setupActiveCoupon({ code: 'HALF50' });
    const user = makeUser(app);
    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'PRO' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/coupon/apply',
      headers: authHeader(user.token),
      payload: { couponCode: 'half50' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ couponCode: 'HALF50', discountAmount: expect.any(Number) });

    const redemptions = await prisma.couponRedemption.findMany({ where: { userId: user.userId } });
    expect(redemptions).toHaveLength(1);
  });

  it('rejeita cupom nominal de outro usuário (403)', async () => {
    const otherUserId = '11111111-1111-1111-1111-111111111111';
    await setupActiveCoupon({ code: 'NOMINAL', restrictedToUserId: otherUserId });
    const user = makeUser(app);
    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'PRO' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/coupon/apply',
      headers: authHeader(user.token),
      payload: { couponCode: 'NOMINAL' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('rejeita cupom inexistente (404)', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);
    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'PRO' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/coupon/apply',
      headers: authHeader(user.token),
      payload: { couponCode: 'DOESNOTEXIST' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('aplica cupom para usuário novo sem assinatura prévia e cria a linha FREE', async () => {
    const plans = await setupActiveCoupon({ code: 'NOVO50' });
    const user = makeUser(app);

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/coupon/apply',
      headers: authHeader(user.token),
      payload: { couponCode: 'novo50' },
    });

    expect(res.statusCode).toBe(201);
    const sub = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
    expect(sub).toMatchObject({ planId: plans.free, status: 'ACTIVE', hadTrial: false });
  });
});
