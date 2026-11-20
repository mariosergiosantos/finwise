import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import { describePlanLimit, UPGRADE_PATH } from "@/lib/plan-gate";

/**
 * Devolve uma função que, se o erro for um 402 de plano, mostra o aviso com o motivo e um
 * atalho para a aba Plano, e responde `true`. Para outros erros não faz nada e responde
 * `false`, deixando a página mostrar a mensagem de erro de sempre.
 *
 * O `navigate` é capturado aqui (dentro do Router) porque o `<Toaster />` fica fora dele em
 * `App.tsx`: um `<Link>` dentro do toast quebraria, então o botão chama `navigate` pelo `onClick`.
 */
export function usePlanLimitToast() {
  const { toast } = useToast();
  const navigate = useNavigate();

  return useCallback(
    (error: unknown): boolean => {
      const notice = describePlanLimit(error);
      if (!notice) return false;

      toast({
        title: notice.title,
        description: notice.description,
        action: { label: "Ver planos", onClick: () => navigate(UPGRADE_PATH) },
      });
      return true;
    },
    [toast, navigate],
  );
}
