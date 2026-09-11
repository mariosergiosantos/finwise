import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface UserSubscription {
  userId: string;
  planId: string;
  planType: string;
  planName: string;
  status: string;
  currentPeriodEnd: string | null;
  features: Array<{ featureKey: string; limit: number | null }>;
}

export function useUserSubscription(userId: string) {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["user-subscription", admin?.id, userId],
    queryFn: () => api.get<UserSubscription>(`/admin/users/${userId}/subscription`),
    enabled: !!admin && !!userId,
  });
}

export function useOverrideSubscription(userId: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: { planId: string; reason: string }) =>
      api.post<UserSubscription>(`/admin/users/${userId}/subscription/override`, data),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["user-subscription", admin?.id, userId] }),
  });
}

export function useApplyCouponToUser(userId: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: { code: string }) =>
      api.post<UserSubscription>(`/admin/users/${userId}/subscription/coupon`, data),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["user-subscription", admin?.id, userId] }),
  });
}
