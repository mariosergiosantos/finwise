import { billingClient, BillingMetrics } from '../../lib/billing-client';

export class DashboardService {
  async getMetrics(months: number | undefined, admin: { id: string; role: string }): Promise<BillingMetrics> {
    return billingClient.getBillingMetrics({ months }, admin);
  }
}

export const dashboardService = new DashboardService();
