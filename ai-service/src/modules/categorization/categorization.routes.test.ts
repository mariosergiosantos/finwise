jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { hasFeatureAccess: jest.fn() },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

jest.mock('./categorization.service', () => ({
  categorizationService: {
    extractTransactionsFromText: jest.fn(),
    categorizeTransactionsBatch: jest.fn(),
  },
}));

jest.mock('../../lib/transaction-cache.service', () => ({
  transactionCacheService: { getStats: jest.fn() },
}));

import { app } from '../../app';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { transactionCacheService } from '../../lib/transaction-cache.service';
import { internalServiceHeader } from '../../test/integration/helpers/auth';

const userId = '11111111-1111-4111-8111-111111111111';

beforeAll(async () => {
  await app.ready();
});

afterEach(() => {
  jest.clearAllMocks();
});

afterAll(async () => {
  await app.close();
});

describe('POST /internal/categorize — allowlist de emissor', () => {
  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      payload: { userId, transactions: [], categories: [] },
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      payload: { userId, transactions: [], categories: [] },
      headers: internalServiceHeader('billing-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('allows the allowed issuer (core-finance-service) through the guard', async () => {
    (billingFeatureGateClient.hasFeatureAccess as jest.Mock).mockResolvedValue(true);
    (getInternalUserConsent as jest.Mock).mockResolvedValue({ aiProcessing: true });

    const response = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      payload: {
        userId,
        transactions: [{ description: 'PADARIA', amount: -100 }],
        categories: [{ id: 'cat-1', name: 'Alimentação' }],
      },
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(response.statusCode).toBe(200);
  });

  // Revisao final (achado I3): o schema tinha max(200) em transactions; um
  // upload real maior caia inteiro no fallback "Outros" do client. Contrato:
  // >200 itens continua sendo aceito e processado.
  it('accepts a batch larger than 200 transactions (contract)', async () => {
    (billingFeatureGateClient.hasFeatureAccess as jest.Mock).mockResolvedValue(true);
    (getInternalUserConsent as jest.Mock).mockResolvedValue({ aiProcessing: true });

    const transactions = Array.from({ length: 250 }, (_, i) => ({
      description: `TRANSACAO ${i}`,
      amount: -10,
    }));

    const response = await app.inject({
      method: 'POST',
      url: '/internal/categorize',
      payload: {
        userId,
        transactions,
        categories: [{ id: 'cat-1', name: 'Alimentação' }],
      },
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(response.statusCode).toBe(200);
  });
});

describe('GET /internal/categorize/stats — allowlist de emissor', () => {
  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({ method: 'GET', url: '/internal/categorize/stats' });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/internal/categorize/stats',
      headers: internalServiceHeader('billing-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  // Lote final (achado 2, pentest 2026-09-26): faltava o caminho feliz — so
  // havia cobertura de 401/403, nunca do 200 real com o payload de estatisticas.
  it('returns the cache stats for an allowed issuer (200)', async () => {
    (transactionCacheService.getStats as jest.Mock).mockResolvedValue({
      totalCached: 42,
      topCategories: [{ category: 'Alimentação', count: 10 }],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/internal/categorize/stats',
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      totalCached: 42,
      topCategories: [{ category: 'Alimentação', count: 10 }],
    });
  });
});

describe('POST /internal/extract — allowlist de emissor', () => {
  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/extract',
      payload: { userId, text: 'compra padaria 10 reais' },
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/extract',
      payload: { userId, text: 'compra padaria 10 reais' },
      headers: internalServiceHeader('billing-service'),
    });

    expect(response.statusCode).toBe(403);
  });
});
