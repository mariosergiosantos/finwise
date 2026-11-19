const buildContextMock = jest.fn();

jest.mock('../analytics/insights/insights-context.service', () => ({
  insightsContextService: { build: (...args: unknown[]) => buildContextMock(...args) },
}));

import { randomUUID } from 'node:crypto';
import { app } from '../../app';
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

describe('GET /internal/sync/analytics-context', () => {
  it('rejects the request when x-service-token is missing (401)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/sync/analytics-context?userId=${userId}`,
    });

    expect(response.statusCode).toBe(401);
  });

  it('rejects an issuer outside the allowlist (403)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/internal/sync/analytics-context?userId=${userId}`,
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(response.statusCode).toBe(403);
  });

  it('allows the allowed issuer (ai-service) through the guard', async () => {
    const context = { period: { focus: 'current_month' }, summary: { income: 0 }, signals: [] };
    buildContextMock.mockResolvedValue(context);

    const response = await app.inject({
      method: 'GET',
      url: `/internal/sync/analytics-context?userId=${userId}`,
      headers: internalServiceHeader('ai-service'),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(context);
    expect(buildContextMock).toHaveBeenCalledWith(userId);
  });

  it('rejects a non-UUID userId (400) instead of reaching the service', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/internal/sync/analytics-context?userId=not-a-uuid',
      headers: internalServiceHeader('ai-service'),
    });

    expect(response.statusCode).toBe(400);
    expect(buildContextMock).not.toHaveBeenCalled();
  });

  it('rejects a missing userId (400)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/internal/sync/analytics-context',
      headers: internalServiceHeader('ai-service'),
    });

    expect(response.statusCode).toBe(400);
  });
});
