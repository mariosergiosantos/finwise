import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useActivateTrial } from "@/hooks/useBillingPlans";
import { useAuth } from "@/hooks/useAuth";
import { canStartTrial, TRIAL_DAYS } from "@/lib/plans";
import { cn } from "@/lib/utils";

interface StartTrialButtonProps {
  planType?: "PRO" | "FAMILY";
  planName?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}

/**
 * Botão "Testar grátis". Não decide se a pessoa pode testar: quem o renderiza checa
 * `canStartTrial(user)` antes, para que telas sem `QueryClientProvider` (e usuários que já
 * testaram) nem cheguem a montar a mutation.
 */
export function StartTrialButton({
  planType = "PRO",
  planName = planType === "FAMILY" ? "Família" : "Pro",
  variant = "default",
  size,
  className,
}: StartTrialButtonProps) {
  const activateTrial = useActivateTrial();

  return (
    <Button
      variant={variant}
      size={size}
      className={cn("gap-2", className)}
      disabled={activateTrial.isPending}
      onClick={() => activateTrial.mutate(planType)}
    >
      <Sparkles className="h-4 w-4" aria-hidden />
      {activateTrial.isPending ? "Ativando..." : `Testar o ${planName} grátis por ${TRIAL_DAYS} dias`}
    </Button>
  );
}

/** Uma linha que tira a dúvida que trava o clique: precisa de cartão? Vai cobrar depois? */
export function TrialTerms({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      Sem cartão. Ao fim dos {TRIAL_DAYS} dias você volta para o Gratuito, sem cobrança.
    </p>
  );
}

/**
 * Link curto para cards pequenos: "Testar grátis" para quem ainda pode testar, "Ver planos"
 * para os demais.
 */
export function TrialOrPlansLink({ className }: { className?: string }) {
  const { user } = useAuth();

  if (canStartTrial(user)) {
    return <StartTrialButton variant="link" size="sm" className={cn("h-auto gap-1.5 p-0 text-xs", className)} />;
  }

  return (
    <Link to="/settings?tab=plan" className={cn("inline-block text-xs font-medium text-primary hover:underline", className)}>
      Ver planos
    </Link>
  );
}
