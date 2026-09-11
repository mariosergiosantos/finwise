import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface PlanFeature {
  featureId: string;
  key: string;
  label: string;
  type: "BOOLEAN" | "LIMIT";
  unit: string | null;
  limit: number | null;
}

export interface MarketingFeature {
  text: string;
  included: boolean;
}

export interface Plan {
  id: string;
  name: string;
  type: string;
  price: number;
  description: string | null;
  isActive: boolean;
  summary: string | null;
  period: string;
  ctaLabel: string | null;
  popular: boolean;
  highlights: string[];
  marketingFeatures: MarketingFeature[];
  features: PlanFeature[];
  createdAt: string;
  updatedAt: string;
}

export function usePlans() {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["plans", admin?.id],
    queryFn: () => api.get<Plan[]>("/admin/plans"),
    enabled: !!admin,
  });
}

export function usePlan(id: string) {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["plans", admin?.id, id],
    queryFn: () => api.get<Plan>(`/admin/plans/${id}`),
    enabled: !!admin && !!id,
  });
}

export function useCreatePlan() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: Omit<Plan, "id" | "features" | "createdAt" | "updatedAt">) =>
      api.post<Plan>("/admin/plans", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["plans", admin?.id] }),
  });
}

export function useUpdatePlan(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: Partial<Omit<Plan, "id" | "features" | "createdAt" | "updatedAt">>) =>
      api.put<Plan>(`/admin/plans/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["plans", admin?.id] }),
  });
}

export function useTogglePlanStatus(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (isActive: boolean) =>
      api.patch<Plan>(`/admin/plans/${id}/status`, { isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["plans", admin?.id] }),
  });
}

export function useReplacePlanFeatures(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (features: Array<{ featureId: string; limit: number | null }>) =>
      api.put<Plan>(`/admin/plans/${id}/features`, { features }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["plans", admin?.id] }),
  });
}
