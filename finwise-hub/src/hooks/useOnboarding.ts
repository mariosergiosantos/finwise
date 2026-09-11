import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth, type OnboardingState, type OnboardingStep } from "@/hooks/useAuth";

/** Passos do checklist "Primeiros passos", na ordem em que sao apresentados. */
export const ONBOARDING_STEPS: OnboardingStep[] = ["account", "categories", "transaction", "budget"];

export const EMPTY_ONBOARDING_STATE: OnboardingState = {
  completedSteps: [],
  completedAt: null,
  dismissedAt: null,
};

/**
 * Marca um passo do onboarding como concluido. O estado vive no `Profile` do
 * auth-service e chega ao frontend dentro de `/auth/me`, por isso o sucesso
 * dispara `refreshUser()` em vez de invalidar uma query propria.
 */
export function useCompleteOnboardingStep() {
  const { refreshUser } = useAuth();

  return useMutation({
    mutationFn: (step: OnboardingStep) =>
      api.post<OnboardingState>(`/auth/onboarding/steps/${step}`, {}),
    onSuccess: () => {
      refreshUser?.();
    },
  });
}

/** Dispensa o checklist de vez. */
export function useDismissOnboarding() {
  const { refreshUser } = useAuth();

  return useMutation({
    mutationFn: () => api.post<OnboardingState>("/auth/onboarding/dismiss", {}),
    onSuccess: () => {
      refreshUser?.();
    },
  });
}
