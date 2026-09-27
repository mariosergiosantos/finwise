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
  it.each(['ai-service', 'auth-service', 'core-finance-service', 'wealth-service'])(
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

  it.each(['core-finance-service', 'wealth-service'])(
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

  // Lote final (achado 2, pentest 2026-09-26): so core-finance-service e
  // wealth-service chamam /family de fato (grep em */src/lib/billing-service.client.ts).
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
