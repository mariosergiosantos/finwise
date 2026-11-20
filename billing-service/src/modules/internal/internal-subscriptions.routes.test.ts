jest.mock('../billing/billing.service', () => ({
  billingService: { getSubscriptionInfo: jest.fn() },
}));

jest.mock('../billing/family.service', () => ({
  familyService: { getActiveMembership: jest.fn() },
}));

import { randomUUID } from 'node:crypto';
import { app } from '../../app';
import { billingService } from '../billing/billing.service';
import { familyService } from '../billing/family.service';
import { internalServiceHeader } from '../../test/integration/helpers/auth';

const userId = randomUUID();

beforeAll(async () => {
  await app.ready();
});

afterEach(() => {
  jest.clearAllMocks();
});

afterAll(async () => {
  await app.close();
});

describe('GET /internal/subscriptions/:userId/features — allowlist de emissor', () => {
  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('admin-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  // Revisao final (achado C2): auth-service chama /features em
  // getBillingSnapshot() para montar o claim planType do access token e o
  // /auth/me — a omissao original derrubava todo usuario PRO/FAMILY para FREE.
  it.each(['ai-service', 'auth-service', 'core-finance-service'])(
    'allows %s (issuer in the allowlist) through the guard',
    async (issuer) => {
      (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({
        planType: 'FREE',
        effectivePlanType: 'FREE',
        status: 'ACTIVE',
        features: [],
      });

      const response = await app.inject({
        method: 'GET',
        url: `/internal/subscriptions/${userId}/features`,
        headers: internalServiceHeader(issuer),
      });

      expect(response.statusCode).toBe(200);
    },
  );
});

// O auth-service montava currentPlan com hadTrial/trialEndsAt/familia FIXOS (false/null) porque este
// endpoint so devolvia o plano: o banner de "teste acabando" nunca tinha dado para aparecer.
describe('GET /internal/subscriptions/:userId/features — snapshot completo', () => {
  it('devolve teste, familia e cancelamento alem do plano e das features', async () => {
    const trialEndsAt = '2026-11-25T00:00:00.000Z';
    (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({
      planType: 'PRO',
      effectivePlanType: 'PRO',
      status: 'TRIAL',
      features: [{ featureKey: 'ai_chat', limit: null }],
      hadTrial: true,
      trialEndsAt,
      daysLeftInTrial: 5,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
      currentPeriodEnd: '2026-12-20T00:00:00.000Z',
      cancelAtPeriodEnd: true,
    });

    const response = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('auth-service'),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      userId,
      planType: 'PRO',
      hadTrial: true,
      trialEndsAt,
      daysLeftInTrial: 5,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
      currentPeriodEnd: '2026-12-20T00:00:00.000Z',
      cancelAtPeriodEnd: true,
    });
  });

  it('um snapshot antigo em cache (sem os campos novos) continua valendo, com valores neutros', async () => {
    (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({
      planType: 'FREE',
      effectivePlanType: 'FREE',
      status: 'ACTIVE',
      features: [],
    });

    const response = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/features`,
      headers: internalServiceHeader('auth-service'),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      hadTrial: false,
      trialEndsAt: null,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    });
  });
});

describe('GET /internal/subscriptions/:userId/family — allowlist de emissor', () => {
  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/family`,
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/family`,
      headers: internalServiceHeader('admin-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it.each(['core-finance-service'])(
    'allows %s (issuer in the allowlist) through the guard',
    async (issuer) => {
      (familyService.getActiveMembership as jest.Mock).mockResolvedValue({
        familyGroupId: null,
        memberIds: [userId],
      });

      const response = await app.inject({
        method: 'GET',
        url: `/internal/subscriptions/${userId}/family`,
        headers: internalServiceHeader(issuer),
      });

      expect(response.statusCode).toBe(200);
    },
  );

  // Lote final (achado 2, pentest 2026-09-26): so core-finance-service
  // chama /family de fato (grep em */src/lib/billing-service.client.ts).
  // ai-service so consulta /features — nao precisa estar nesta allowlist.
  it('rejects ai-service on /family even though it is allowed on /features', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/family`,
      headers: internalServiceHeader('ai-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('rejects auth-service on /family (only calls /features)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${userId}/family`,
      headers: internalServiceHeader('auth-service'),
    });

    expect(response.statusCode).toBe(403);
  });
});
