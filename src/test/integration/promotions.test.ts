import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../generated/prisma-admin';
import {
  startIntegrationRuntime,
  resetIntegrationDatabase,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { seedAndLoginAdmin, authHeader } from './helpers/auth';
import {
  resetWiremock,
  stubJson,
  samplePromotion,
  sampleCoupon,
} from './helpers/wiremock';

describe('Jornada: Promoções e cupons (via billing stub)', () => {
  let app: FastifyInstance;
  let prisma: PrismaClient;

  beforeAll(async () => {
    ({ app, prisma } = await startIntegrationRuntime());
  });

  beforeEach(async () => {
    await resetIntegrationDatabase(prisma);
    await resetWiremock(WIREMOCK_URL);
  });

  afterAll(async () => {
    await stopIntegrationRuntime();
  });

  it('lista promoções repassando o envelope paginado do billing', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });
    await stubJson(WIREMOCK_URL, 'GET', { urlPath: '/internal/admin/promotions' }, 200, {
      promotions: [samplePromotion()],
      total: 1,
      page: 1,
      limit: 20,
    });

    const response = await app.inject({
      method: 'GET',
      url: '/admin/promotions',
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.total).toBe(1);
    expect(body.promotions).toHaveLength(1);
  });

  it('SUPERADMIN cria promoção via billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    const created = samplePromotion({ name: 'Natal', status: 'DRAFT' });
    await stubJson(WIREMOCK_URL, 'POST', { urlPath: '/internal/admin/promotions' }, 201, created);

    const response = await app.inject({
      method: 'POST',
      url: '/admin/promotions',
      headers: authHeader(admin.accessToken),
      payload: {
        name: 'Natal',
        discountType: 'PERCENTAGE',
        discountValue: 20,
        startsAt: new Date().toISOString(),
      },
    });

    expect([200, 201]).toContain(response.statusCode);
    expect(response.json().name).toBe('Natal');
  });

  it('lista cupons via billing-service', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });
    await stubJson(WIREMOCK_URL, 'GET', { urlPath: '/internal/admin/coupons' }, 200, [sampleCoupon()]);

    const response = await app.inject({
      method: 'GET',
      url: '/admin/coupons',
      headers: authHeader(admin.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as Array<{ code: string }>;
    expect(body[0].code).toBe('WELCOME10');
  });

  it('SUPERADMIN cria cupom vinculado a uma promoção', async () => {
    const admin = await seedAndLoginAdmin(app, prisma, { role: 'SUPERADMIN' });
    const created = sampleCoupon({ code: 'NATAL10' });
    await stubJson(WIREMOCK_URL, 'POST', { urlPath: '/internal/admin/coupons' }, 201, created);

    const response = await app.inject({
      method: 'POST',
      url: '/admin/coupons',
      headers: authHeader(admin.accessToken),
      payload: {
        promotionId: '22222222-2222-4222-8222-222222222222',
        code: 'NATAL10',
      },
    });

    expect([200, 201]).toContain(response.statusCode);
    expect(response.json().code).toBe('NATAL10');
  });

  it('SUPPORT não pode criar cupom (403)', async () => {
    const support = await seedAndLoginAdmin(app, prisma, { role: 'SUPPORT' });

    const response = await app.inject({
      method: 'POST',
      url: '/admin/coupons',
      headers: authHeader(support.accessToken),
      payload: { promotionId: '22222222-2222-4222-8222-222222222222', code: 'NOPE10' },
    });
    expect(response.statusCode).toBe(403);
  });
});
