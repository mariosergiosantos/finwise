import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { retryUnlessUpgradeRequired } from '@/lib/plan-gate';

export type InstitutionType = 'bank' | 'broker' | 'credit_card' | 'insurance' | 'other';

export const INSTITUTION_TYPE_LABELS: Record<InstitutionType, string> = {
  bank: 'Banco',
  broker: 'Corretora',
  credit_card: 'Cartão de crédito',
  insurance: 'Seguradora',
  other: 'Outro',
};

export interface InstitutionProduct {
  id: string;
  type: InstitutionType;
  nickname?: string | null;
}

export interface Institution {
  id: string;
  name: string;
  sigla: string;
  color: string;
  products: InstitutionProduct[];
}

export function useInstitutions() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['institutions', user?.id],
    queryFn: () => api.get<Institution[]>('/institutions'),
    enabled: !!user,
    // Instituições só servem a investimentos e financiamentos, do plano pago: sem retry no 402.
    retry: retryUnlessUpgradeRequired,
  });
}

export function useCreateInstitution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; sigla: string; color: string }) =>
      api.post<Institution>('/institutions', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useUpdateInstitution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string; name?: string; sigla?: string; color?: string }) =>
      api.put<Institution>(`/institutions/${id}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useDeleteInstitution() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/institutions/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ institutionId, ...data }: { institutionId: string; type: InstitutionType; nickname?: string }) =>
      api.post<InstitutionProduct>(`/institutions/${institutionId}/products`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useUpdateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ institutionId, productId, ...data }: { institutionId: string; productId: string; type?: InstitutionType; nickname?: string }) =>
      api.put<InstitutionProduct>(`/institutions/${institutionId}/products/${productId}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ institutionId, productId }: { institutionId: string; productId: string }) =>
      api.delete<void>(`/institutions/${institutionId}/products/${productId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institutions'] }),
  });
}
