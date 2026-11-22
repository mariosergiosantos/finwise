import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface Promotion {
  id: string;
  name: string;
  description: string | null;
  discountType: "PERCENTAGE" | "FIXED_AMOUNT";
  discountValue: number;
  isPublic: boolean;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "EXPIRED";
  startsAt: string;
  expiresAt: string | null;
  maxRedemptions: number | null;
  currentRedemptions: number;
  createdAt: string;
  updatedAt: string;
}

// Corpo aceito pelo admin-service em POST /admin/promotions: startsAt é obrigatório, o resto é opcional.
export interface CreatePromotionInput {
  name: string;
  description?: string;
  discountType: Promotion["discountType"];
  discountValue: number;
  isPublic: boolean;
  startsAt: string;
  expiresAt?: string;
  maxRedemptions?: number;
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
    mutationFn: (data: CreatePromotionInput) =>
      api.post<Promotion>("/admin/promotions", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["promotions", admin?.id] }),
  });
}

export function useUpdatePromotion(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: Partial<Omit<CreatePromotionInput, "discountType" | "expiresAt">> & { expiresAt?: string | null }) =>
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
