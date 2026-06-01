import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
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

export function formatPrice(price: number): string {
  if (price === 0) return "R$ 0";
  return `R$ ${price.toLocaleString("pt-BR")}`;
}
