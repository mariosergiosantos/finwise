import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export interface UserSubscription {
  userId: string;
  planId: string;
  // Nome, tipo, fim do periodo e features vem do billing; ficam opcionais para a tela nao quebrar se faltarem.
  planType?: string;
  planName?: string;
  status: string;
  currentPeriodEnd?: string | null;
  features?: Array<{ featureKey: string; limit: number | null }>;
}

export function useUserSubscription(userId: string) {
  const { admin } = useAdminAuth();
  return useQuery({
    queryKey: ["user-subscription", admin?.id, userId],
    queryFn: () => api.get<UserSubscription>(`/admin/users/${userId}/subscription`),
    enabled: !!admin && !!userId,
  });
}

export function useOverrideSubscription(userId: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    mutationFn: (data: { planId: string; reason: string }) =>
      api.post<UserSubscription>(`/admin/users/${userId}/subscription/override`, data),
    // Por prefixo: a consulta foi feita com o que a pessoa digitou (UUID ou e-mail), e `userId` aqui e o resolvido.
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["user-subscription", admin?.id] }),
  });
}

export function useApplyCouponToUser(userId: string) {
  const qc = useQueryClient();
  const { admin } = useAdminAuth();
  return useMutation({
    // O formulario fala em "code"; o admin-service espera `couponCode`.
    mutationFn: ({ code }: { code: string }) =>
      api.post<UserSubscription>(`/admin/users/${userId}/subscription/coupon`, { couponCode: code }),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["user-subscription", admin?.id] }),
  });
}
