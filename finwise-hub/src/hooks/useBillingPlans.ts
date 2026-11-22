import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useAuth, type User } from "@/hooks/useAuth";

export interface MarketingFeature {
  text: string;
  included: boolean;
}

export interface BillingPlan {
  id: string;
  name: string;
  type: "FREE" | "PRO" | "FAMILY";
  price: number;
  description: string;
  summary: string | null;
  period: string;
  ctaLabel: string | null;
  popular: boolean;
  highlights: string[];
  marketingFeatures: MarketingFeature[];
  features: Array<{ featureKey: string; limit: number | null }>;
}

export interface UpdateCurrentPlanInput {
  planType: "FREE" | "PRO" | "FAMILY";
}

export function useBillingPlans() {
  return useQuery({
    queryKey: ["billing-plans"],
    queryFn: () => api.get<BillingPlan[]>("/plans"),
    staleTime: 30 * 1000,
  });
}

export function useUpdateCurrentPlan() {
  const { refreshUser } = useAuth();
  return useMutation({
    mutationFn: (data: UpdateCurrentPlanInput) =>
      api.put<User>("/subscriptions/me/plan", data),
    onSuccess: async () => {
      await refreshUser?.();
      toast.success("Plano atualizado com sucesso.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao atualizar plano.");
    },
  });
}

export interface ActivateTrialResponse {
  message: string;
  trialEndsAt: string;
  daysLeft: number;
}

/**
 * Ativa o teste grátis (7 dias, sem cartão). O plano muda para todas as telas, então além de
 * recarregar o usuário invalida todas as queries: as de funcionalidade paga estavam em cache
 * com o 402 e continuariam mostrando o convite de upgrade.
 */
export function useActivateTrial() {
  const { refreshUser } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (planType: "PRO" | "FAMILY" = "PRO") =>
      api.post<ActivateTrialResponse>("/subscriptions/trial", { planType }),
    onSuccess: async (result) => {
      await refreshUser?.();
      await queryClient.invalidateQueries();
      const endsAt = new Date(result.trialEndsAt).toLocaleDateString("pt-BR");
      toast.success("Teste grátis ativado!", {
        description: `Tudo liberado até ${endsAt}. Depois disso você volta para o Gratuito, sem cobrança.`,
      });
    },
    onError: (error: Error) => {
      toast.error(error.message || "Não foi possível ativar o teste grátis.");
    },
  });
}

export function formatPrice(price: number): string {
  if (price === 0) return "R$ 0";
  return `R$ ${price.toLocaleString("pt-BR")}`;
}

// --- Billing real (gateway de pagamento) ---------------------------------------------

export interface BillingConfig {
  paymentsEnabled: boolean;
  provider: "stripe" | "mercadopago";
  /**
   * Sem pagamentos, se a troca direta para plano pago (modo demonstração) está ligada. Em produção
   * vem false e o billing recusa a troca (403). Backend antigo não manda o campo.
   */
  demoPlanChange?: boolean;
}

/**
 * Fonte única de verdade da feature flag: consulta o backend em vez de depender de uma
 * variável VITE_* (que exigiria rebuild do bundle para alternar). `paymentsEnabled` some
 * como `false` em qualquer estado de carregamento/erro — a flag falha para o comportamento
 * mockado atual, nunca para o fluxo de checkout.
 */
export function useBillingConfig() {
  return useQuery({
    queryKey: ["billing-config"],
    queryFn: () => api.get<BillingConfig>("/billing/config"),
    staleTime: 5 * 60 * 1000,
  });
}

export interface CreateCheckoutInput {
  planType: "PRO" | "FAMILY";
  couponCode?: string;
}

export interface CheckoutSessionResponse {
  checkoutUrl: string;
}

export function useCreateCheckout() {
  return useMutation({
    mutationFn: (data: CreateCheckoutInput) =>
      api.post<CheckoutSessionResponse>("/subscriptions/checkout", data),
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao iniciar o checkout.");
    },
  });
}

export interface Invoice {
  id: string;
  provider: string;
  amount: number;
  currency: string;
  status: "PAID" | "OPEN" | "FAILED" | "REFUNDED";
  paidAt: string | null;
  periodStart: string;
  periodEnd: string;
  hostedInvoiceUrl: string | null;
}

export function useInvoices() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["invoices", user?.id],
    queryFn: () => api.get<Invoice[]>("/subscriptions/me/invoices"),
    enabled: !!user,
  });
}

export interface CancelSubscriptionResponse {
  message: string;
  cancelAtPeriodEnd: boolean;
}

export interface CancelSubscriptionOptions {
  /** Status de erro tratados pela tela, que por isso não ganham o aviso padrão. */
  silentOn?: number[];
}

/** Desfaz o cancelamento agendado: a assinatura volta a renovar. */
export function useReactivateSubscription() {
  const { refreshUser } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.post<CancelSubscriptionResponse>("/subscriptions/me/reactivate", {}),
    onSuccess: async () => {
      await refreshUser?.();
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      toast.success("Assinatura reativada: ela volta a renovar normalmente.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Erro ao reativar assinatura.");
    },
  });
}

export function useCancelSubscription(options: CancelSubscriptionOptions = {}) {
  const { refreshUser } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.post<CancelSubscriptionResponse>("/subscriptions/me/cancel", {}),
    onSuccess: async () => {
      await refreshUser?.();
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      toast.success("Assinatura marcada para cancelamento ao fim do período vigente.");
    },
    onError: (error: Error) => {
      if (error instanceof ApiError && options.silentOn?.includes(error.status)) return;
      toast.error(error.message || "Erro ao cancelar assinatura.");
    },
  });
}
