import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

/** Fatia do plano de divisão da renda em que a despesa da categoria entra. */
export type CategoryRuleType = 'ESSENTIAL' | 'LIFESTYLE' | 'FINANCIAL_GOALS';

export interface UserCategory {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
  parentId?: string | null;
  ruleType?: CategoryRuleType | null;
  isSystem: boolean;
  children?: UserCategory[];
}

export interface CategoryVisibility {
  categoryId: string;
  hidden: boolean;
}

export function useUserCategories() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["user-categories", user?.id],
    queryFn: () => api.get<UserCategory[]>("/categories"),
    enabled: !!user,
  });
}

export function useCategoryVisibility() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["category-visibility", user?.id],
    queryFn: () => api.get<CategoryVisibility[]>("/categories/visibility"),
    enabled: !!user,
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: { name: string; parentId?: string | null; icon?: string | null; color?: string | null; ruleType?: CategoryRuleType | null }) =>
      api.post("/categories", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-categories"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      // O tipo da categoria decide a fatia do plano na tela de Análise.
      queryClient.invalidateQueries({ queryKey: ["analytics-overview"] });
    },
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; name?: string; parentId?: string | null; icon?: string | null; color?: string | null; ruleType?: CategoryRuleType | null }) =>
      api.put(`/categories/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-categories"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      queryClient.invalidateQueries({ queryKey: ["analytics-overview"] });
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.delete(`/categories/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-categories"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
  });
}

function flattenUserCategories(cats: UserCategory[]): UserCategory[] {
  return cats.flatMap(c => [c, ...(c.children ? flattenUserCategories(c.children) : [])]);
}

export function useFlatCategories() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["user-categories-flat", user?.id],
    queryFn: async () => {
      const response = await api.get<UserCategory[]>("/categories");
      return flattenUserCategories(response);
    },
    enabled: !!user,
  });
}

export function useToggleCategoryVisibility() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, hidden }: { id: string; hidden: boolean }) =>
      api.patch(`/categories/system/${id}/visibility`, { hidden }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["category-visibility"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
  });
}
