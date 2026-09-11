import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface Promotion {
  id: string;
  name: string;
  description: string | null;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: number;
  isPublic: boolean;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "EXPIRED";
  startsAt: string | null;
  expiresAt: string | null;
  maxRedemptions: number | null;
  redemptionsCount: number;
  createdAt: string;
  updatedAt: string;
}

export function usePromotions() {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["promotions", admin?.id],
    queryFn: () => api.get<Promotion[]>("/admin/promotions"),
    enabled: !!admin,
  });
}

export function usePromotion(id: string) {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["promotions", admin?.id, id],
    queryFn: () => api.get<Promotion>(`/admin/promotions/${id}`),
    enabled: !!admin && !!id,
  });
}

export function useCreatePromotion() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: Omit<Promotion, "id" | "status" | "redemptionsCount" | "createdAt" | "updatedAt">) =>
      api.post<Promotion>("/admin/promotions", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["promotions", admin?.id] }),
  });
}

export function useUpdatePromotion(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: Partial<Omit<Promotion, "id" | "status" | "redemptionsCount" | "createdAt" | "updatedAt">>) =>
      api.put<Promotion>(`/admin/promotions/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["promotions", admin?.id] }),
  });
}

export function useUpdatePromotionStatus(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (status: Promotion["status"]) =>
      api.patch<Promotion>(`/admin/promotions/${id}/status`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["promotions", admin?.id] }),
  });
}

export function useDeletePromotion() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/admin/promotions/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["promotions", admin?.id] }),
  });
}
