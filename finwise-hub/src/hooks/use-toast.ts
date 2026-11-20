import { useCallback, useMemo, type ReactNode } from "react";
import { toast as sonner } from "sonner";

/**
 * Adaptador do antigo `useToast` (Radix) sobre o `sonner`, o único sistema de toasts do app.
 * Antes os dois rodavam lado a lado e o Radix tinha TOAST_LIMIT=1: um toast apagava o anterior.
 * Mantém a assinatura `toast({ title, description, variant })` para as telas que já a usam; código
 * novo pode chamar `toast` do `sonner` direto.
 */
export interface ToastInput {
  title?: ReactNode;
  description?: ReactNode;
  /** `destructive` vira toast de erro; o padrão é neutro. */
  variant?: "default" | "destructive";
  duration?: number;
  /** Botão de ação do toast. */
  action?: { label: string; onClick: () => void };
}

function toast({ title, description, variant, duration, action }: ToastInput) {
  // Só com descrição, ela é a mensagem principal (o sonner exige um título).
  const message = title ?? description ?? "";
  const options = { description: title ? description : undefined, duration, ...(action ? { action } : {}) };
  const id = variant === "destructive" ? sonner.error(message, options) : sonner(message, options);

  return { id, dismiss: () => sonner.dismiss(id) };
}

function dismiss(toastId?: string | number) {
  sonner.dismiss(toastId);
}

function useToast() {
  const stable = useCallback(toast, []);
  return useMemo(() => ({ toast: stable, dismiss }), [stable]);
}

export { useToast, toast };
