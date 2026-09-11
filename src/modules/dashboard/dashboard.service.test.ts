jest.mock('../../lib/billing-client', () => ({
  billingClient: {
    getBillingMetrics: jest.fn(),
  },
}));

import { billingClient } from '../../lib/billing-client';
import { DashboardService } from './dashboard.service';

const service = new DashboardService();
const client = billingClient as jest.Mocked<typeof billingClient>;
const admin = { id: 'admin-uuid', role: 'SUPPORT' };

const mockMetrics = {
  snapshot: {
    mrr: 4348.1,
    activeSubscribers: { total: 142, pro: 120, family: 22 },
    trialSubscribers: { total: 18, pro: 15, family: 3 },
    churn: { periodDays: 30, canceledCount: 6, scheduledCancellations: 4, ratePercent: 4.23 },
    arpu: 30.62,
    ltv: 724.11,
  },
  revenueByMonth: [{ month: '2026-09', totalPaid: 4348.1, invoiceCount: 138 }],
  generatedAt: '2026-09-11T14:32:00.000Z',
};

beforeEach(() => jest.clearAllMocks());

describe('DashboardService.getMetrics', () => {
  it('repassa months e o admin autenticado ao billing-client', async () => {
    client.getBillingMetrics.mockResolvedValue(mockMetrics);

    const result = await service.getMetrics(3, admin);

    expect(result).toEqual(mockMetrics);
    expect(client.getBillingMetrics).toHaveBeenCalledWith({ months: 3 }, admin);
  });

  it('repassa months undefined quando não informado na querystring', async () => {
    client.getBillingMetrics.mockResolvedValue(mockMetrics);

    await service.getMetrics(undefined, admin);

    expect(client.getBillingMetrics).toHaveBeenCalledWith({ months: undefined }, admin);
  });

  it('propaga erro do billing-client sem tratamento especial', async () => {
    client.getBillingMetrics.mockRejectedValue(Object.assign(new Error('Erro no billing-service'), { statusCode: 500 }));

    await expect(service.getMetrics(6, admin)).rejects.toMatchObject({ statusCode: 500 });
  });
});
