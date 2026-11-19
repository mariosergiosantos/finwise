jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

jest.mock('./financial-insight.service', () => ({
  financialInsightsService: { generate: jest.fn(), getRecent: jest.fn() },
}));

import { app } from '../../app';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { financialInsightsService } from './financial-insight.service';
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

describe('POST /internal/financial-insights — allowlist de emissor', () => {
  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      payload: { userId, context: {} },
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      payload: { userId, context: {} },
      headers: internalServiceHeader('billing-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('allows the allowed issuer (core-finance-service) through the guard', async () => {
    (getInternalUserConsent as jest.Mock).mockResolvedValue({ aiProcessing: true });
    (financialInsightsService.generate as jest.Mock).mockResolvedValue([]);

    const response = await app.inject({
      method: 'POST',
      url: '/internal/financial-insights',
      payload: { userId, context: { signals: [] } },
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(response.statusCode).toBe(200);
  });
});

describe('GET /internal/financial-insights — allowlist de emissor', () => {
  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/financial-insights?userId=${userId}`,
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/financial-insights?userId=${userId}`,
      headers: internalServiceHeader('billing-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('allows the allowed issuer (core-finance-service) through the guard', async () => {
    (financialInsightsService.getRecent as jest.Mock).mockResolvedValue([]);

    const response = await app.inject({
      method: 'GET',
      url: `/internal/financial-insights?userId=${userId}`,
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(response.statusCode).toBe(200);
  });
});
