import { useCallback, useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";

/** Recuperação de senha do admin (rotas públicas `/admin/auth/forgot-password` e `/admin/auth/reset-password`). */

export const RESEND_COOLDOWN_SECONDS = 60;

export interface ForgotPasswordResponse {
  message: string;
  resendAvailableIn: number;
}

export interface ResetPasswordInput {
  email: string;
  code: string;
  newPassword: string;
}

export type SendLimitReason = "cooldown" | "hourly_limit";

export interface SendLimit {
  reason: SendLimitReason;
  retryAfter: number;
}

export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: (email: string) => api.post<ForgotPasswordResponse>("/admin/auth/forgot-password", { email }),
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (data: ResetPasswordInput) => api.post<void>("/admin/auth/reset-password", data),
  });
}

/** Lê o 429 do backend (cooldown de 60 s ou limite de 5 códigos por hora). */
export function getSendLimit(error: unknown): SendLimit | null {
  if (!(error instanceof ApiError) || error.status !== 429) return null;
  const body = error.body as { reason?: unknown; retryAfter?: unknown } | null;
  const retryAfter = typeof body?.retryAfter === "number" ? body.retryAfter : RESEND_COOLDOWN_SECONDS;
  const reason: SendLimitReason = body?.reason === "hourly_limit" ? "hourly_limit" : "cooldown";
  return { reason, retryAfter };
}

/** Contagem regressiva em segundos, baseada em prazo (não acumula atraso dos timers). */
export function useCountdown() {
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (deadline === null) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) {
        setDeadline(null);
      }
    }, 250);
    return () => clearInterval(id);
  }, [deadline]);

  const start = useCallback((seconds: number) => {
    const current = Date.now();
    setNow(current);
    setDeadline(seconds > 0 ? current + seconds * 1000 : null);
  }, []);

  const remaining = deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));

  return { remaining, start };
}

export function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
