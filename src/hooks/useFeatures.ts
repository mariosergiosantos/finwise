import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export type FeatureType = "BOOLEAN" | "LIMIT";

export interface Feature {
  id: string;
  key: string;
  label: string;
  description: string | null;
  type: FeatureType;
  unit: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type FeatureInput = {
  key: string;
  label: string;
  description?: string;
  type: FeatureType;
  unit?: string;
  sortOrder?: number;
};

export function useFeatures() {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["features", admin?.id],
    queryFn: () => api.get<Feature[]>("/admin/features"),
    enabled: !!admin,
  });
}

export function useCreateFeature() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: FeatureInput) => api.post<Feature>("/admin/features", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["features", admin?.id] }),
  });
}

export function useUpdateFeature(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: Partial<FeatureInput>) => api.put<Feature>(`/admin/features/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["features", admin?.id] }),
  });
}

export function useDeleteFeature() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/admin/features/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["features", admin?.id] }),
  });
}
