import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface Coupon {
  id: string;
  code: string;
  promotionId: string;
  maxUses: number | null;
  currentUses: number;
  restrictedToUserId: string | null;
  isRevoked: boolean;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CouponUsage {
  code: string;
  isRevoked: boolean;
  currentUses: number;
  maxUses: number | null;
  redemptions: Array<{
    id: string;
    userId: string;
    subscriptionId: string;
    appliedAt: string;
    discountAmount: number;
  }>;
}

export function useCoupons(promotionId?: string) {
  const { admin } = useAdminAuth();
  const params = promotionId ? `?promotionId=${promotionId}` : "";
  return useQuery({
    queryKey: ["coupons", admin?.id, promotionId],
    queryFn: () => api.get<Coupon[]>(`/admin/coupons${params}`),
    enabled: !!admin,
  });
}

export function useCreateCoupon() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: { promotionId: string; code: string }) =>
      api.post<Coupon>("/admin/coupons", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["coupons", admin?.id] }),
  });
}

export function useRevokeCoupon() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (id: string) => api.patch(`/admin/coupons/${id}/revoke`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["coupons", admin?.id] }),
  });
}

export function useCouponUsage(code: string) {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["coupons", admin?.id, "usage", code],
    queryFn: () => api.get<CouponUsage>(`/admin/coupons/${code}/usage`),
    enabled: !!admin && !!code,
  });
}
