import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { serviceHeader } from './helpers/auth';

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

async function createPromotion(overrides: Record<string, unknown> = {}) {
  const res = await app.inject({
    method: 'POST',
    url: '/internal/admin/promotions',
    headers: { ...serviceHeader(), 'x-acting-admin-id': randomUUID() },
    payload: {
      name: 'Black Friday',
      discountType: 'PERCENTAGE',
      discountValue: 20,
      startsAt: new Date(Date.now() - 60_000).toISOString(),
      isPublic: true,
      ...overrides,
    },
  });
  return res;
}

describe('Jornada admin: promoções', () => {
  it('cria, lista e obtém promoção', async () => {
    const create = await createPromotion();
    expect(create.statusCode).toBe(201);
    const promo = create.json();
    expect(promo).toMatchObject({ name: 'Black Friday', status: 'DRAFT', discountValue: 20 });

    const list = await app.inject({
      method: 'GET',
      url: '/internal/admin/promotions',
      headers: serviceHeader(),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);

    const getOne = await app.inject({
      method: 'GET',
      url: `/internal/admin/promotions/${promo.id}`,
      headers: serviceHeader(),
    });
    expect(getOne.statusCode).toBe(200);
    expect(getOne.json().id).toBe(promo.id);
  });

  it('respeita a máquina de estados de status (DRAFT->ACTIVE ok, DRAFT->EXPIRED inválido)', async () => {
    const promo = (await createPromotion()).json();

    const invalid = await app.inject({
      method: 'PATCH',
      url: `/internal/admin/promotions/${promo.id}/status`,
      headers: serviceHeader(),
      payload: { status: 'EXPIRED' },
    });
    expect(invalid.statusCode).toBe(422);

    const activate = await app.inject({
      method: 'PATCH',
      url: `/internal/admin/promotions/${promo.id}/status`,
      headers: serviceHeader(),
      payload: { status: 'ACTIVE' },
    });
    expect(activate.statusCode).toBe(200);
    expect(activate.json().status).toBe('ACTIVE');

    const pause = await app.inject({
      method: 'PATCH',
      url: `/internal/admin/promotions/${promo.id}/status`,
      headers: serviceHeader(),
      payload: { status: 'PAUSED' },
    });
    expect(pause.statusCode).toBe(200);
    expect(pause.json().status).toBe('PAUSED');
  });

  it('expira promoção via soft delete', async () => {
    const promo = (await createPromotion()).json();
    const del = await app.inject({
      method: 'DELETE',
      url: `/internal/admin/promotions/${promo.id}`,
      headers: serviceHeader(),
    });
    expect(del.statusCode).toBe(200);
    expect(del.json().status).toBe('EXPIRED');

    const inDb = await prisma.promotion.findUnique({ where: { id: promo.id } });
    expect(inDb?.status).toBe('EXPIRED');
  });
});

describe('Jornada admin: cupons', () => {
  it('cria cupom, rejeita código duplicado (409) e lista por promoção', async () => {
    const promo = (await createPromotion()).json();

    const create = await app.inject({
      method: 'POST',
      url: '/internal/admin/coupons',
      headers: serviceHeader(),
      payload: { promotionId: promo.id, code: 'bf20', maxUses: 100 },
    });
    expect(create.statusCode).toBe(201);
    // código é normalizado para uppercase
    expect(create.json().code).toBe('BF20');

    const duplicate = await app.inject({
      method: 'POST',
      url: '/internal/admin/coupons',
      headers: serviceHeader(),
      payload: { promotionId: promo.id, code: 'BF20' },
    });
    expect(duplicate.statusCode).toBe(409);

    const list = await app.inject({
      method: 'GET',
      url: `/internal/admin/coupons?promotionId=${promo.id}`,
      headers: serviceHeader(),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);
  });

  it('cria cupom para promoção inexistente retorna 404', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/internal/admin/coupons',
      headers: serviceHeader(),
      payload: { promotionId: randomUUID(), code: 'GHOST' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('revoga cupom e impede revogação dupla (422), consulta uso por código', async () => {
    const promo = (await createPromotion()).json();
    const coupon = (await app.inject({
      method: 'POST',
      url: '/internal/admin/coupons',
      headers: serviceHeader(),
      payload: { promotionId: promo.id, code: 'REV10' },
    })).json();

    const revoke = await app.inject({
      method: 'PATCH',
      url: `/internal/admin/coupons/${coupon.id}/revoke`,
      headers: serviceHeader(),
    });
    expect(revoke.statusCode).toBe(200);
    expect(revoke.json().isRevoked).toBe(true);

    const revokeAgain = await app.inject({
      method: 'PATCH',
      url: `/internal/admin/coupons/${coupon.id}/revoke`,
      headers: serviceHeader(),
    });
    expect(revokeAgain.statusCode).toBe(422);

    const usage = await app.inject({
      method: 'GET',
      url: '/internal/admin/coupons/REV10/usage',
      headers: serviceHeader(),
    });
    expect(usage.statusCode).toBe(200);
    expect(usage.json()).toMatchObject({ code: 'REV10', isRevoked: true, currentUses: 0 });
    expect(usage.json().redemptions).toEqual([]);
  });
});
