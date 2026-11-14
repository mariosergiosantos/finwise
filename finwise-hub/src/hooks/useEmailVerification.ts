import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

/**
 * Confirmação de e-mail (`/auth/email-verification/*`). O estado vive no auth-service e chega
 * dentro de `/auth/me` (campo `emailVerified`), por isso o sucesso dispara `refreshUser()` em vez
 * de invalidar uma query própria. Os limites de reenvio (429) seguem o mesmo contrato da
 * recuperação de senha: use `getSendLimit` de `usePasswordRecovery`.
 */

export const EMAIL_CODE_LENGTH = 6;

export interface SendEmailVerificationResponse {
  message: string;
  /** Presente no 202; o 200 de "já confirmado" traz `emailVerified: true`. */
  resendAvailableIn?: number;
  emailVerified?: boolean;
}

export function useSendEmailVerification() {
  const { refreshUser } = useAuth();

  return useMutation({
    mutationFn: () => api.post<SendEmailVerificationResponse>("/auth/email-verification/send", {}),
    onSuccess: (response) => {
      // Já estava confirmado (ex.: em outra aba): atualiza o usuário e o aviso some.
      if (response.emailVerified) refreshUser?.();
    },
  });
}

export function useConfirmEmail() {
  const { refreshUser } = useAuth();

  return useMutation({
    mutationFn: (code: string) =>
      api.post<{ message: string; emailVerified: true }>("/auth/email-verification/confirm", { code }),
    onSuccess: () => {
      refreshUser?.();
    },
  });
}
