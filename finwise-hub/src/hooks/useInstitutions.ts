import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

export interface Institution {
  id: string;
  name: string;
  sigla: string;
  color: string;
}

export interface InstitutionInput {
  name: string;
  sigla: string;
  color: string;
}

export function useInstitutions() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['institutions', user?.id],
    queryFn: () => api.get<Institution[]>('/institutions'),
    enabled: !!user,
  });
}

// Contas embutem a instituição, então qualquer mudança nela invalida as contas também.
function invalidateInstitutionData(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ['institutions'] });
  queryClient.invalidateQueries({ queryKey: ['accounts'] });
  queryClient.invalidateQueries({ queryKey: ['accounts-summary'] });
  // Investimentos e financiamentos guardam uma cópia do nome, que o backend acerta ao renomear.
  queryClient.invalidateQueries({ queryKey: ['investments'] });
  queryClient.invalidateQueries({ queryKey: ['investments-summary'] });
  queryClient.invalidateQueries({ queryKey: ['financings'] });
  queryClient.invalidateQueries({ queryKey: ['financings-summary'] });
}

export function useCreateInstitution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: InstitutionInput) => api.post<Institution>('/institutions', data),
    onSuccess: () => invalidateInstitutionData(queryClient),
  });
}

export function useUpdateInstitution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: Partial<InstitutionInput> & { id: string }) =>
      api.put<Institution>(`/institutions/${id}`, data),
    onSuccess: () => invalidateInstitutionData(queryClient),
  });
}

export function useDeleteInstitution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/institutions/${id}`),
    onSuccess: () => invalidateInstitutionData(queryClient),
  });
}
