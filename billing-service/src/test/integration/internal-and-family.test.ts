import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { authHeader, internalServiceHeader, makeUser, seedPlans } from './helpers/auth';
import { stubAuthUserByEmail } from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;
const AUTH_URL = process.env.AUTH_SERVICE_URL ?? 'http://localhost:8088';

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

describe('Jornada interna: snapshot de features (consumido por outros serviços)', () => {
  it('retorna snapshot PRO para usuário assinante, com service token', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();
    await prisma.userSubscription.create({
      data: { userId, planId: plans.pro, status: 'ACTIVE' },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('core-finance-service'),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      userId,
      planType: 'PRO',
      effectivePlanType: 'PRO',
      status: 'ACTIVE',
    });
    expect(res.json().features.length).toBeGreaterThan(0);
  });

  it('retorna fallback FREE para usuário sem assinatura', async () => {
    await seedPlans(prisma);
    const userId = randomUUID();
    const res = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('core-finance-service'),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().planType).toBe('FREE');
  });

  it('rejeita sem service token (401)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${randomUUID()}/features`,
    });
    expect(res.statusCode).toBe(401);
  });

  it('retorna snapshot PAST_DUE mantendo as features do plano (carência)', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();
    await prisma.userSubscription.create({
      data: { userId, planId: plans.pro, status: 'PAST_DUE' },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ userId, planType: 'PRO', effectivePlanType: 'PRO', status: 'PAST_DUE' });
    expect(res.json().features.length).toBeGreaterThan(0);
  });
});

describe('Jornada interna: o snapshot traz teste, família e cancelamento (consumido pelo auth-service)', () => {
  // O auth-service montava currentPlan com hadTrial/trialEndsAt fixos: o banner de "teste acabando" nunca tinha dado.
  it('devolve o fim do teste e os dias restantes de quem está em trial', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();
    const trialEndsAt = new Date(Date.now() + 3 * 86_400_000);
    await prisma.userSubscription.create({
      data: { userId, planId: plans.pro, status: 'TRIAL', hadTrial: true, trialEndsAt },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('auth-service'),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'TRIAL', hadTrial: true, trialEndsAt: trialEndsAt.toISOString(), daysLeftInTrial: 3 });
  });

  it('devolve o cancelamento agendado e o fim do período pago', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();
    const currentPeriodEnd = new Date(Date.now() + 10 * 86_400_000);
    await prisma.userSubscription.create({
      data: { userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_x', currentPeriodEnd, cancelAtPeriodEnd: true },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('auth-service'),
    });

    expect(res.json()).toMatchObject({ cancelAtPeriodEnd: true, currentPeriodEnd: currentPeriodEnd.toISOString() });
  });

  it('quem nunca teve teste nem cancelou recebe valores neutros', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();
    await prisma.userSubscription.create({ data: { userId, planId: plans.pro, status: 'ACTIVE' } });

    const res = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('auth-service'),
    });

    expect(res.json()).toMatchObject({ hadTrial: false, trialEndsAt: null, daysLeftInTrial: null, cancelAtPeriodEnd: false, currentPeriodEnd: null });
  });
});

describe('Jornada admin: gestão de assinatura de usuário', () => {
  it('força override de plano e consulta a assinatura resultante', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();

    const override = await app.inject({
      method: 'POST',
      url: `/internal/admin/users/${userId}/subscription/override`,
      headers: internalServiceHeader('admin-service'),
      payload: { planId: plans.pro, reason: 'cortesia de suporte' },
    });
    expect(override.statusCode).toBe(200);
    expect(override.json()).toMatchObject({ userId, planId: plans.pro, status: 'ACTIVE' });

    const get = await app.inject({
      method: 'GET',
      url: `/internal/admin/users/${userId}/subscription`,
      headers: internalServiceHeader('admin-service'),
    });
    expect(get.statusCode).toBe(200);
    expect(get.json().planId).toBe(plans.pro);
  });

  it('override para plano inexistente retorna 404', async () => {
    await seedPlans(prisma);
    const res = await app.inject({
      method: 'POST',
      url: `/internal/admin/users/${randomUUID()}/subscription/override`,
      headers: internalServiceHeader('admin-service'),
      payload: { planId: randomUUID(), reason: 'x' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('aplica cupom em nome do usuário (por admin)', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();
    await prisma.userSubscription.create({
      data: { userId, planId: plans.pro, status: 'ACTIVE' },
    });
    const promotion = await prisma.promotion.create({
      data: {
        name: 'AdminPromo',
        discountType: 'FIXED_AMOUNT',
        discountValue: 5,
        startsAt: new Date(Date.now() - 60_000),
        status: 'ACTIVE',
        isPublic: false,
        createdByAdminId: '00000000-0000-0000-0000-000000000000',
      },
    });
    await prisma.coupon.create({ data: { promotionId: promotion.id, code: 'ADMIN5' } });

    const res = await app.inject({
      method: 'POST',
      url: `/internal/admin/users/${userId}/subscription/coupon`,
      headers: internalServiceHeader('admin-service'),
      payload: { couponCode: 'ADMIN5' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ couponCode: 'ADMIN5', discountAmount: 5 });
  });

  it('aplica cupom por admin em usuário sem assinatura prévia e cria a linha FREE', async () => {
    const plans = await seedPlans(prisma);
    const userId = randomUUID();
    const promotion = await prisma.promotion.create({
      data: {
        name: 'AdminPromoNovo',
        discountType: 'FIXED_AMOUNT',
        discountValue: 5,
        startsAt: new Date(Date.now() - 60_000),
        status: 'ACTIVE',
        isPublic: false,
        createdByAdminId: '00000000-0000-0000-0000-000000000000',
      },
    });
    await prisma.coupon.create({ data: { promotionId: promotion.id, code: 'ADMINNOVO' } });

    const res = await app.inject({
      method: 'POST',
      url: `/internal/admin/users/${userId}/subscription/coupon`,
      headers: internalServiceHeader('admin-service'),
      payload: { couponCode: 'ADMINNOVO' },
    });

    expect(res.statusCode).toBe(201);
    const sub = await prisma.userSubscription.findUnique({ where: { userId } });
    expect(sub).toMatchObject({ planId: plans.free, status: 'ACTIVE' });
  });
});

describe('Jornada usuário: grupo familiar (toca auth-service via WireMock)', () => {
  it('dono FAMILY convida membro, membro aceita e herda o plano', async () => {
    await seedPlans(prisma);
    const owner = makeUser(app);
    const inviteeId = randomUUID();
    const inviteeEmail = 'invitee@integration.test';

    // owner vira FAMILY
    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(owner.token),
      payload: { planType: 'FAMILY' },
    });

    // auth-service stub: resolve o e-mail do convidado
    await stubAuthUserByEmail(AUTH_URL, {
      id: inviteeId,
      email: inviteeEmail,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const invite = await app.inject({
      method: 'POST',
      url: '/subscriptions/family/invite',
      headers: authHeader(owner.token),
      payload: { email: inviteeEmail },
    });
    expect(invite.statusCode).toBe(201);
    const memberId = invite.json().memberId;

    // o convidado aceita (JWT do convidado)
    const invitee = makeUser(app, { userId: inviteeId, email: inviteeEmail });
    const accept = await app.inject({
      method: 'POST',
      url: `/subscriptions/family/accept/${memberId}`,
      headers: authHeader(invitee.token),
    });
    expect(accept.statusCode).toBe(200);

    // membro herda FAMILY como effectivePlanType
    const me = await app.inject({
      method: 'GET',
      url: '/subscriptions/me',
      headers: authHeader(invitee.token),
    });
    expect(me.json()).toMatchObject({ effectivePlanType: 'FAMILY', isFamilyMember: true });

    // dono remove o membro
    const remove = await app.inject({
      method: 'DELETE',
      url: `/subscriptions/family/members/${memberId}`,
      headers: authHeader(owner.token),
    });
    expect(remove.statusCode).toBe(204);

    const member = await prisma.familyMember.findUnique({ where: { id: memberId } });
    expect(member?.status).toBe('REMOVED');
  });

  it('convite falha (409) quando o usuário não é dono de plano FAMILY', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);
    await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'FREE' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/family/invite',
      headers: authHeader(user.token),
      payload: { email: 'someone@integration.test' },
    });
    expect(res.statusCode).toBe(409);
  });
});
