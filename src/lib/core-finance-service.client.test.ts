jest.mock('../config/env', () => ({
  env: { CORE_FINANCE_SERVICE_URL: 'http://core.test' },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { CoreFinanceServiceClient } from './core-finance-service.client';
import { runWithLogContext } from './logger-instance';

const client = new CoreFinanceServiceClient('http://core.test');

beforeEach(() => {
  global.fetch = jest.fn();
});

describe('CoreFinanceServiceClient.getAnalyticsContext', () => {
  it('retorna o contexto e envia userId + service token + correlation id', async () => {
    const ctx = { summary: {}, subscriptions: [], budgets_variance: [], recent_transactions: [] };
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => ctx });
    const result = await runWithLogContext({ correlationId: 'correlation-core' }, async () => {
      return client.getAnalyticsContext('user-1');
    });
    expect(result).toEqual(ctx);
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toContain('/internal/sync/analytics-context');
    expect(String(url)).toContain('userId=user-1');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
    expect(opts.headers['x-correlation-id']).toBe('correlation-core');
  });

  it('lança erro quando resposta não é ok', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 502 });
    await expect(client.getAnalyticsContext('user-1')).rejects.toThrow('returned 502');
  });
});
