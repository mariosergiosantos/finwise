import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface DefaultCategory {
  id: string;
  name: string;
  parentId: string | null;
  ruleType: string | null;
  transactionType: string | null;
  icon: string | null;
  color: string | null;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  children?: DefaultCategory[];
}

export function useDefaultCategories() {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["default-categories", admin?.id],
    queryFn: () => api.get<DefaultCategory[]>("/admin/default-categories"),
    enabled: !!admin,
  });
}

export function useCreateDefaultCategory() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: Omit<DefaultCategory, "id" | "isSystem" | "createdAt" | "updatedAt" | "children">) =>
      api.post<DefaultCategory>("/admin/default-categories", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["default-categories", admin?.id] }),
  });
}

export function useUpdateDefaultCategory(id: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: Partial<Omit<DefaultCategory, "id" | "isSystem" | "createdAt" | "updatedAt" | "children">>) =>
      api.patch<DefaultCategory>(`/admin/default-categories/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["default-categories", admin?.id] }),
  });
}

export function useDeleteDefaultCategory() {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/admin/default-categories/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["default-categories", admin?.id] }),
  });
}
