import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { authHeader, makeUser, seedPlans } from './helpers/auth';
import {
  findWiremockRequests,
  resetWiremock,
  stubAuthUserById,
  stubPaymentCheckoutSession,
} from './helpers/wiremock';
import { findNotificationRequests } from './helpers/notification-stream';

// billing-service não tem cadastro próprio: os usuários vêm do auth-service via JWT.
const WIREMOCK_URL = process.env.AUTH_SERVICE_URL ?? 'http://localhost:8088';
const PAYMENT_WEBHOOK_SECRET = 'integration-payment-webhook-secret';

let app: FastifyInstance;
let prisma: PrismaClient;
// `env` é o mesmo objeto singleton usado por billing.service.ts/payment.service.ts —
// mutá-lo em runtime liga/desliga a feature flag sem precisar de uma segunda instância
// de app/PrismaClient (duas instâncias de PrismaClient no mesmo processo colidem no
// engine WASM do Prisma 7 — "memory access out of bounds" — então uma única instância
// compartilhada, com o flag alternado nos describes, é o caminho seguro aqui).
let env: typeof import('../../config/env')['env'];

function signStripeWebhook(rawBody: string, secret = PAYMENT_WEBHOOK_SECRET): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

async function stubCancelSubscription(): Promise<void> {
  await fetch(`${WIREMOCK_URL}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request: { method: 'POST', urlPathPattern: '/v1/subscriptions/.*' },
      response: { status: 200, headers: { 'Content-Type': 'application/json' }, jsonBody: {} },
    }),
  });
}

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
  ({ env } = await import('../../config/env'));
});

afterAll(async () => {
  env.PAYMENTS_ENABLED = false;
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

describe('Jornada: billing real desligado (comportamento padrão inalterado)', () => {
  it('reporta paymentsEnabled=false na configuração pública', async () => {
    const res = await app.inject({ method: 'GET', url: '/billing/config' });
    expect(res.json()).toEqual({ paymentsEnabled: false, provider: 'stripe', demoPlanChange: true });
  });

  it('bloqueia o checkout com 409 quando PAYMENTS_ENABLED=false', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    const res = await app.inject({
      method: 'POST',
      url: '/subscriptions/checkout',
      headers: authHeader(user.token),
      payload: { planType: 'PRO' },
    });

    expect(res.statusCode).toBe(409);
  });

  it('continua trocando de plano instantaneamente pela rota legada', async () => {
    await seedPlans(prisma);
    const user = makeUser(app);

    const res = await app.inject({
      method: 'PUT',
      url: '/subscriptions/me/plan',
      headers: authHeader(user.token),
      payload: { planType: 'PRO' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ planType: 'PRO' });
  });

  describe('sem troca de plano de demonstração (padrão em produção, BIL-01)', () => {
    // O `env` é o singleton do app: restaura o valor mesmo se a asserção falhar.
    async function withoutDemoPlanChange(run: () => Promise<void>): Promise<void> {
      const previous = env.ALLOW_DEMO_PLAN_CHANGE;
      env.ALLOW_DEMO_PLAN_CHANGE = false;
      try {
        await run();
      } finally {
        env.ALLOW_DEMO_PLAN_CHANGE = previous;
      }
    }

    it('recusa o plano pago com 403 e não muda a assinatura', () => withoutDemoPlanChange(async () => {
      await seedPlans(prisma);
      const user = makeUser(app);

      const res = await app.inject({
        method: 'PUT',
        url: '/subscriptions/me/plan',
        headers: authHeader(user.token),
        payload: { planType: 'PRO' },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({
        message: expect.stringContaining('teste grátis'),
        paidPlanUnavailable: true,
      });
      expect(await prisma.userSubscription.findUnique({ where: { userId: user.userId } })).toBeNull();
    }));

    it('a configuração pública avisa o hub que a troca direta está desligada', () => withoutDemoPlanChange(async () => {
      const res = await app.inject({ method: 'GET', url: '/billing/config' });
      expect(res.json()).toEqual({ paymentsEnabled: false, provider: 'stripe', demoPlanChange: false });
    }));
  });
});

describe('Jornada: billing real ligado', () => {
  beforeAll(() => {
    env.PAYMENTS_ENABLED = true;
    env.PAYMENT_PROVIDER = 'stripe';
    env.PAYMENT_API_BASE_URL = WIREMOCK_URL;
    env.PAYMENT_API_KEY = 'integration-payment-api-key';
    env.PAYMENT_WEBHOOK_SECRET = PAYMENT_WEBHOOK_SECRET;
    env.PAYMENT_SUCCESS_URL = 'http://localhost:8080/settings?checkout=success';
    env.PAYMENT_CANCEL_URL = 'http://localhost:8080/settings?checkout=cancel';
  });

  afterAll(() => {
    env.PAYMENTS_ENABLED = false;
  });

  describe('checkout', () => {
    it('bloqueia upgrade pago pela rota legada com 402 checkoutRequired', async () => {
      await seedPlans(prisma);
      const user = makeUser(app);

      const res = await app.inject({
        method: 'PUT',
        url: '/subscriptions/me/plan',
        headers: authHeader(user.token),
        payload: { planType: 'PRO' },
      });

      expect(res.statusCode).toBe(402);
      expect(res.json()).toMatchObject({ checkoutRequired: true });
    });

    it('desliga a rota legada de cupom com 409 e não gasta o cupom (BIL-06)', async () => {
      await seedPlans(prisma);
      const user = makeUser(app);

      const res = await app.inject({
        method: 'POST',
        url: '/subscriptions/coupon/apply',
        headers: authHeader(user.token),
        payload: { couponCode: 'QUALQUER' },
      });

      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ message: expect.stringContaining('checkout') });
    });

    it('cria a sessão de checkout no gateway e persiste o CheckoutSession pendente', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await stubAuthUserById(WIREMOCK_URL, {
        id: user.userId,
        email: user.email,
        deletedAt: null,
        purgeScheduledAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await stubPaymentCheckoutSession(WIREMOCK_URL, { id: 'cs_test_1', url: 'https://checkout.stripe.test/cs_test_1' });

      const res = await app.inject({
        method: 'POST',
        url: '/subscriptions/checkout',
        headers: authHeader(user.token),
        payload: { planType: 'PRO' },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ checkoutUrl: 'https://checkout.stripe.test/cs_test_1' });

      const requests = await findWiremockRequests(WIREMOCK_URL, '/v1/checkout/sessions');
      expect(requests).toHaveLength(1);
      expect(requests[0].request.body).toContain('client_reference_id=' + user.userId);
      expect(requests[0].request.body).toContain('unit_amount%5D=1990');

      const session = await prisma.checkoutSession.findUnique({ where: { providerSessionId: 'cs_test_1' } });
      expect(session).toMatchObject({ userId: user.userId, planId: plans.pro, status: 'PENDING' });
      expect(Number(session?.amount)).toBe(19.9);
    });

    it('aplica o desconto do cupom no valor enviado ao gateway', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await stubAuthUserById(WIREMOCK_URL, {
        id: user.userId,
        email: user.email,
        deletedAt: null,
        purgeScheduledAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await stubPaymentCheckoutSession(WIREMOCK_URL, { id: 'cs_test_2', url: 'https://checkout.stripe.test/cs_test_2' });

      const promotion = await prisma.promotion.create({
        data: {
          name: '20% OFF',
          discountType: 'PERCENTAGE',
          discountValue: 20,
          status: 'ACTIVE',
          startsAt: new Date(Date.now() - 1000),
          createdByAdminId: '00000000-0000-4000-8000-000000000000',
        },
      });
      await prisma.coupon.create({ data: { promotionId: promotion.id, code: 'SAVE20' } });

      // Plano PRO = 19.9; 20% de desconto = 3.98; valor final = 15.92 (=1592 centavos).
      const res = await app.inject({
        method: 'POST',
        url: '/subscriptions/checkout',
        headers: authHeader(user.token),
        payload: { planType: 'PRO', couponCode: 'save20' },
      });

      expect(res.statusCode).toBe(201);

      const requests = await findWiremockRequests(WIREMOCK_URL, '/v1/checkout/sessions');
      expect(requests[0].request.body).toContain('unit_amount%5D=1592');

      const session = await prisma.checkoutSession.findUnique({ where: { providerSessionId: 'cs_test_2' } });
      expect(session).toMatchObject({ couponCode: 'SAVE20', planId: plans.pro });
      expect(Number(session?.amount)).toBe(15.92);
      expect(Number(session?.discountAmount)).toBe(3.98);
    });

    it('rejeita cupom inválido sem chamar o gateway', async () => {
      await seedPlans(prisma);
      const user = makeUser(app);
      await stubAuthUserById(WIREMOCK_URL, {
        id: user.userId,
        email: user.email,
        deletedAt: null,
        purgeScheduledAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      const res = await app.inject({
        method: 'POST',
        url: '/subscriptions/checkout',
        headers: authHeader(user.token),
        payload: { planType: 'PRO', couponCode: 'NOPE' },
      });

      expect(res.statusCode).toBe(404);
      const requests = await findWiremockRequests(WIREMOCK_URL, '/v1/checkout/sessions');
      expect(requests).toHaveLength(0);
    });
  });

  describe('webhook do gateway de pagamento', () => {
    it('rejeita um webhook com assinatura inválida sem persistir nada', async () => {
      const rawBody = JSON.stringify({ id: 'evt_bad', type: 'checkout.session.completed', data: { object: {} } });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=deadbeef' },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(401);
      expect(await prisma.paymentEvent.count()).toBe(0);
    });

    it('checkout.completed ativa o plano e sincroniza o entitlement do usuário', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.checkoutSession.create({
        data: {
          userId: user.userId,
          planId: plans.family,
          provider: 'stripe',
          providerSessionId: 'cs_webhook_1',
          status: 'PENDING',
          amount: 29.9,
          checkoutUrl: 'https://checkout.stripe.test/cs_webhook_1',
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      });

      const rawBody = JSON.stringify({
        id: 'evt_checkout_1',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_webhook_1',
            client_reference_id: user.userId,
            customer: 'cus_test_1',
            subscription: 'sub_test_1',
          },
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);

      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({
        planId: plans.family,
        status: 'ACTIVE',
        provider: 'stripe',
        providerCustomerId: 'cus_test_1',
        providerSubscriptionId: 'sub_test_1',
      });

      const checkoutSession = await prisma.checkoutSession.findUnique({ where: { providerSessionId: 'cs_webhook_1' } });
      expect(checkoutSession?.status).toBe('COMPLETED');

      const familyGroup = await prisma.familyGroup.findUnique({ where: { ownerId: user.userId } });
      expect(familyGroup).not.toBeNull();

      const me = await app.inject({
        method: 'GET',
        url: '/subscriptions/me',
        headers: authHeader(user.token),
      });
      expect(me.json()).toMatchObject({ planType: 'FAMILY', effectivePlanType: 'FAMILY' });
    });

    it('reentrega do mesmo evento é idempotente (no-op)', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.checkoutSession.create({
        data: {
          userId: user.userId,
          planId: plans.pro,
          provider: 'stripe',
          providerSessionId: 'cs_webhook_2',
          status: 'PENDING',
          amount: 19.9,
          checkoutUrl: 'https://checkout.stripe.test/cs_webhook_2',
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      });

      const rawBody = JSON.stringify({
        id: 'evt_checkout_2',
        type: 'checkout.session.completed',
        data: { object: { id: 'cs_webhook_2', client_reference_id: user.userId, subscription: 'sub_test_2' } },
      });
      const signature = signStripeWebhook(rawBody);

      const first = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signature },
        payload: rawBody,
      });
      const second = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signature },
        payload: rawBody,
      });

      expect(first.statusCode).toBe(200);
      expect(second.statusCode).toBe(200);
      expect(await prisma.paymentEvent.count({ where: { providerEventId: 'evt_checkout_2' } })).toBe(1);
    });

    it('invoice.paid registra a fatura, atualiza o período e envia o e-mail de recibo', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await stubAuthUserById(WIREMOCK_URL, {
        id: user.userId,
        email: user.email,
        deletedAt: null,
        purgeScheduledAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_3' },
      });

      const periodStart = Math.floor(Date.now() / 1000);
      const periodEnd = periodStart + 30 * 24 * 60 * 60;
      const rawBody = JSON.stringify({
        id: 'evt_invoice_1',
        type: 'invoice.paid',
        data: {
          object: {
            id: 'in_test_1',
            subscription: 'sub_test_3',
            amount_paid: 1990,
            currency: 'brl',
            hosted_invoice_url: 'https://invoice.stripe.test/in_test_1',
            period_start: periodStart,
            period_end: periodEnd,
            metadata: { userId: user.userId },
          },
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);

      const invoice = await prisma.invoice.findUnique({ where: { providerInvoiceId: 'in_test_1' } });
      expect(invoice).toMatchObject({ userId: user.userId, currency: 'BRL', status: 'PAID' });
      expect(Number(invoice?.amount)).toBe(19.9);

      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription?.currentPeriodEnd?.toISOString()).toBe(new Date(periodEnd * 1000).toISOString());

      const notifications = await findNotificationRequests();
      const paymentEmail = notifications.find((r) => r.templateKey === 'payment-confirmed');
      expect(paymentEmail).toBeDefined();
    });

    it('payment.failed marca a assinatura como PAST_DUE', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await stubAuthUserById(WIREMOCK_URL, {
        id: user.userId,
        email: user.email,
        deletedAt: null,
        purgeScheduledAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_4' },
      });

      const rawBody = JSON.stringify({
        id: 'evt_failed_1',
        type: 'invoice.payment_failed',
        data: { object: { subscription: 'sub_test_4', metadata: { userId: user.userId } } },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);
      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription?.status).toBe('PAST_DUE');

      const me = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(user.token) });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ planType: 'PRO', effectivePlanType: 'PRO', status: 'PAST_DUE' });
      // Carência: PAST_DUE mantém as features do plano.
      expect(me.json().features.length).toBeGreaterThan(0);
    });

    it('subscription.canceled rebaixa o usuário para FREE', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_5' },
      });

      const rawBody = JSON.stringify({
        id: 'evt_canceled_1',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_test_5', metadata: { userId: user.userId } } },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);

      const me = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(user.token) });
      expect(me.json()).toMatchObject({ planType: 'FREE', effectivePlanType: 'FREE' });
    });

    it('subscription.canceled de uma assinatura antiga (reentrega fora de ordem) não derruba a assinatura atual (C6.1)', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      // O usuário já trocou sub_old por sub_new (voltou para FREE e assinou de novo) antes do
      // customer.subscription.deleted de sub_old chegar — o Stripe não garante ordem e reenvia
      // por até 3 dias.
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_new' },
      });

      const rawBody = JSON.stringify({
        id: 'evt_canceled_old_1',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_old', metadata: { userId: user.userId } } },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);

      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({ planId: plans.pro, providerSubscriptionId: 'sub_new' });

      const me = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(user.token) });
      expect(me.json()).toMatchObject({ planType: 'PRO', effectivePlanType: 'PRO' });

      const event = await prisma.paymentEvent.findFirst({ where: { providerEventId: 'evt_canceled_old_1' } });
      expect(event?.status).toBe('PROCESSED');
    });

    it('invoice.paid no formato atual do Stripe (metadata em parent.subscription_details) registra a fatura', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_basil_1' },
      });

      const periodStart = Math.floor(Date.now() / 1000);
      const periodEnd = periodStart + 30 * 24 * 60 * 60;
      const rawBody = JSON.stringify({
        id: 'evt_invoice_basil_1',
        type: 'invoice.paid',
        data: {
          object: {
            id: 'in_test_basil_1',
            amount_paid: 1990,
            currency: 'brl',
            period_start: periodStart,
            period_end: periodEnd,
            metadata: {},
            parent: {
              type: 'subscription_details',
              subscription_details: { subscription: 'sub_test_basil_1', metadata: { userId: user.userId, planType: 'PRO' } },
            },
          },
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);
      const invoice = await prisma.invoice.findUnique({ where: { providerInvoiceId: 'in_test_basil_1' } });
      expect(invoice).toMatchObject({ userId: user.userId, status: 'PAID' });
      const event = await prisma.paymentEvent.findFirst({ where: { providerEventId: 'evt_invoice_basil_1' } });
      expect(event?.status).toBe('PROCESSED');
    });

    it('invoice.payment_failed sem userId resolve o dono pela assinatura no banco e marca PAST_DUE', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_basil_2' },
      });

      const rawBody = JSON.stringify({
        id: 'evt_failed_basil_1',
        type: 'invoice.payment_failed',
        data: {
          object: {
            id: 'in_test_basil_2',
            metadata: {},
            parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_test_basil_2', metadata: {} } },
          },
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);
      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription?.status).toBe('PAST_DUE');
      const event = await prisma.paymentEvent.findFirst({ where: { providerEventId: 'evt_failed_basil_1' } });
      expect(event?.status).toBe('PROCESSED');
    });

    it('invoice.payment_failed tardio de uma assinatura antiga (já trocada) não derruba a assinatura atual (M2)', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      // O usuário já trocou sub_old por sub_new antes deste invoice.payment_failed tardio
      // (reentrega fora de ordem, o mesmo cenário de C6.1) chegar.
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_new' },
      });

      const rawBody = JSON.stringify({
        id: 'evt_failed_old_1',
        type: 'invoice.payment_failed',
        data: {
          object: {
            id: 'in_old_1',
            metadata: {},
            parent: {
              type: 'subscription_details',
              subscription_details: { subscription: 'sub_old', metadata: { userId: user.userId } },
            },
          },
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);

      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({ planId: plans.pro, status: 'ACTIVE', providerSubscriptionId: 'sub_new' });

      const me = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(user.token) });
      expect(me.json()).toMatchObject({ planType: 'PRO', status: 'ACTIVE' });

      const event = await prisma.paymentEvent.findFirst({ where: { providerEventId: 'evt_failed_old_1' } });
      expect(event?.status).toBe('PROCESSED');
    });
  });

  describe('cancelamento de assinatura pelo usuário', () => {
    it('agenda o cancelamento para o fim do período vigente', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_6' },
      });
      await stubCancelSubscription();

      const res = await app.inject({
        method: 'POST',
        url: '/subscriptions/me/cancel',
        headers: authHeader(user.token),
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ cancelAtPeriodEnd: true });

      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription?.cancelAtPeriodEnd).toBe(true);
    });

    it('retorna 409 quando a assinatura não está vinculada a um gateway', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.userSubscription.create({ data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE' } });

      const res = await app.inject({
        method: 'POST',
        url: '/subscriptions/me/cancel',
        headers: authHeader(user.token),
      });

      expect(res.statusCode).toBe(409);
    });

    it('depois de cancelar, a assinatura informa o cancelamento e até quando vai o acesso; reativar desfaz', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      const currentPeriodEnd = new Date(Date.now() + 12 * 86_400_000);
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_7', currentPeriodEnd },
      });
      await stubCancelSubscription();

      await app.inject({ method: 'POST', url: '/subscriptions/me/cancel', headers: authHeader(user.token) });
      const canceled = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(user.token) });
      expect(canceled.json()).toMatchObject({ cancelAtPeriodEnd: true, currentPeriodEnd: currentPeriodEnd.toISOString() });

      const reactivated = await app.inject({ method: 'POST', url: '/subscriptions/me/reactivate', headers: authHeader(user.token) });
      expect(reactivated.statusCode).toBe(200);
      expect(reactivated.json()).toMatchObject({ cancelAtPeriodEnd: false });

      const after = await app.inject({ method: 'GET', url: '/subscriptions/me', headers: authHeader(user.token) });
      expect(after.json()).toMatchObject({ cancelAtPeriodEnd: false, currentPeriodEnd: currentPeriodEnd.toISOString() });
      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription?.cancelAtPeriodEnd).toBe(false);
    });

    it('reativar sem cancelamento agendado retorna 409 e não muda nada', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await prisma.userSubscription.create({
        data: { userId: user.userId, planId: plans.pro, status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_test_8' },
      });

      const res = await app.inject({ method: 'POST', url: '/subscriptions/me/reactivate', headers: authHeader(user.token) });

      expect(res.statusCode).toBe(409);
    });

    it('reativar exige autenticação', async () => {
      const res = await app.inject({ method: 'POST', url: '/subscriptions/me/reactivate' });

      expect(res.statusCode).toBe(401);
    });
  });

  describe('downgrade para FREE pela rota legada (bug 4)', () => {
    function stripeImmediateCancelBody(subscriptionId: string, status: number): Record<string, unknown> {
      if (status < 400) return { id: subscriptionId, status: 'canceled' };
      // O corpo de erro do Stripe para "assinatura não existe mais" (C6.2) — só esse
      // formato faz o provider tratar o 404 como já cancelada; qualquer outro 404 (ex.:
      // PAYMENT_API_BASE_URL mal configurada, proxy no caminho) vira erro genérico.
      if (status === 404) return { error: { code: 'resource_missing', type: 'invalid_request_error' } };
      return { error: { message: 'gateway fora do ar' } };
    }

    async function stubStripeImmediateCancel(subscriptionId: string, status: number): Promise<void> {
      const response = await fetch(`${WIREMOCK_URL}/__admin/mappings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request: { method: 'DELETE', urlPath: `/v1/subscriptions/${subscriptionId}` },
          response: {
            status,
            headers: { 'Content-Type': 'application/json' },
            jsonBody: stripeImmediateCancelBody(subscriptionId, status),
          },
        }),
      });
      if (!response.ok) {
        throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
      }
    }

    async function createLinkedProSubscription(userId: string, proPlanId: string, subscriptionId: string) {
      await prisma.userSubscription.create({
        data: {
          userId,
          planId: proPlanId,
          status: 'ACTIVE',
          provider: 'stripe',
          providerCustomerId: `cus_${subscriptionId}`,
          providerSubscriptionId: subscriptionId,
          currentPeriodEnd: new Date(Date.now() + 86_400_000),
        },
      });
    }

    it('cancela a assinatura no gateway na hora e desvincula a assinatura local', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await createLinkedProSubscription(user.userId, plans.pro, 'sub_test_7');
      await stubStripeImmediateCancel('sub_test_7', 200);

      const res = await app.inject({
        method: 'PUT',
        url: '/subscriptions/me/plan',
        headers: authHeader(user.token),
        payload: { planType: 'FREE' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ planType: 'FREE' });
      expect(await findWiremockRequests(WIREMOCK_URL, '/v1/subscriptions/sub_test_7')).toHaveLength(1);

      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({
        planId: plans.free,
        provider: null,
        providerCustomerId: null,
        providerSubscriptionId: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      });
    });

    it('responde 502 e mantém o plano pago quando o gateway falha', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await createLinkedProSubscription(user.userId, plans.pro, 'sub_test_8');
      await stubStripeImmediateCancel('sub_test_8', 500);

      const res = await app.inject({
        method: 'PUT',
        url: '/subscriptions/me/plan',
        headers: authHeader(user.token),
        payload: { planType: 'FREE' },
      });

      expect(res.statusCode).toBe(502);
      expect(res.json()).toEqual({
        message: 'Não foi possível cancelar a cobrança no gateway de pagamento. Seu plano não foi alterado; tente novamente.',
      });
      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({ planId: plans.pro, providerSubscriptionId: 'sub_test_8' });
    });

    it('trata 404 do gateway (assinatura já cancelada fora do app) como cancelada e segue com o downgrade', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await createLinkedProSubscription(user.userId, plans.pro, 'sub_test_404');
      await stubStripeImmediateCancel('sub_test_404', 404);

      const res = await app.inject({
        method: 'PUT',
        url: '/subscriptions/me/plan',
        headers: authHeader(user.token),
        payload: { planType: 'FREE' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ planType: 'FREE' });
      expect(await findWiremockRequests(WIREMOCK_URL, '/v1/subscriptions/sub_test_404')).toHaveLength(1);

      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({
        planId: plans.free,
        providerSubscriptionId: null,
      });
    });

    it('webhook customer.subscription.deleted que chega depois do cancelamento imediato é aceito sem efeito', async () => {
      const plans = await seedPlans(prisma);
      const user = makeUser(app);
      await createLinkedProSubscription(user.userId, plans.pro, 'sub_test_9');
      await stubStripeImmediateCancel('sub_test_9', 200);

      const downgrade = await app.inject({
        method: 'PUT',
        url: '/subscriptions/me/plan',
        headers: authHeader(user.token),
        payload: { planType: 'FREE' },
      });
      expect(downgrade.statusCode).toBe(200);
      expect(await findWiremockRequests(WIREMOCK_URL, '/v1/subscriptions/sub_test_9')).toHaveLength(1);

      const rawBody = JSON.stringify({
        id: 'evt_canceled_after_downgrade',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_test_9', metadata: { userId: user.userId } } },
      });
      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payments',
        headers: { 'content-type': 'application/json', 'stripe-signature': signStripeWebhook(rawBody) },
        payload: rawBody,
      });

      expect(res.statusCode).toBe(200);
      const subscription = await prisma.userSubscription.findUnique({ where: { userId: user.userId } });
      expect(subscription).toMatchObject({ planId: plans.free, providerSubscriptionId: null });
    });
  });

  describe('configuração pública de billing', () => {
    it('reporta paymentsEnabled=true enquanto a flag estiver ligada', async () => {
      const res = await app.inject({ method: 'GET', url: '/billing/config' });
      expect(res.json()).toEqual({ paymentsEnabled: true, provider: 'stripe', demoPlanChange: true });
    });
  });
});
