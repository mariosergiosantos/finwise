import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export type InstitutionType = 'bank' | 'broker' | 'credit_card' | 'insurance' | 'other';

export const INSTITUTION_TYPE_LABELS: Record<InstitutionType, string> = {
  bank: 'Banco',
  broker: 'Corretora',
  credit_card: 'Cartão de crédito',
  insurance: 'Seguradora',
  other: 'Outro',
};

export interface Institution {
  id: string;
  name: string;
  type: InstitutionType;
  sigla: string;
  color: string;
}

export function useInstitutions() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["institutions", user?.id],
    queryFn: () => api.get<Institution[]>("/institutions"),
    enabled: !!user,
  });
}

export function useCreateInstitution() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: Omit<Institution, 'id'>) => api.post("/institutions", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["institutions"] });
    },
  });
}

export function useUpdateInstitution() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...data }: Partial<Institution> & { id: string }) =>
      api.put(`/institutions/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["institutions"] });
    },
  });
}

export function useDeleteInstitution() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.delete(`/institutions/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["institutions"] });
    },
  });
}
