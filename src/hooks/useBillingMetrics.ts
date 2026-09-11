import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface SubscriberBreakdown {
  total: number;
  pro: number;
  family: number;
}

export interface ChurnMetrics {
  periodDays: number;
  canceledCount: number;
  scheduledCancellations: number;
  ratePercent: number | null;
}

export interface DashboardSnapshot {
  mrr: number;
  activeSubscribers: SubscriberBreakdown;
  trialSubscribers: SubscriberBreakdown;
  churn: ChurnMetrics;
  arpu: number | null;
  ltv: number | null;
}

export interface RevenueMonth {
  month: string;
  totalPaid: number;
  invoiceCount: number;
}

export interface BillingMetrics {
  snapshot: DashboardSnapshot;
  revenueByMonth: RevenueMonth[];
  generatedAt: string;
}

export function useBillingMetrics(months = 6) {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["billing-metrics", admin?.id, months],
    queryFn: () => api.get<BillingMetrics>(`/admin/dashboard/metrics?months=${months}`),
    enabled: !!admin,
  });
}
