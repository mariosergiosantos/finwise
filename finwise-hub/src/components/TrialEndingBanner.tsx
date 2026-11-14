import { useState } from "react";
import { Link } from "react-router-dom";
import { Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { getPlanDefinition, resolveCurrentPlan } from "@/lib/plans";

/** O aviso aparece nos dois últimos dias, a mesma janela do e-mail do billing-service. */
const WARNING_DAYS = 2;
const DISMISS_KEY = "finwise-trial-banner-dismissed";

// A chave guarda o fim do teste: dispensar vale para este teste, não para um futuro.
function readDismissed(): string | null {
  try {
    return window.localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

function saveDismissed(trialEndsAt: string): void {
  try {
    window.localStorage.setItem(DISMISS_KEY, trialEndsAt);
  } catch {
    // sem storage (aba anônima, bloqueio): o aviso só volta a aparecer na próxima página
  }
}

/**
 * Faixa no topo do app quando o teste grátis está acabando. Sem ela o teste terminava em
 * silêncio: o fim é aplicado na leitura da assinatura e as telas pagas simplesmente voltavam a
 * ficar trancadas.
 */
export function TrialEndingBanner() {
  const { user } = useAuth();
  const plan = user?.currentPlan;
  const trialEndsAt = plan?.trialEndsAt ?? null;
  const [dismissedFor, setDismissedFor] = useState<string | null>(readDismissed);

  const daysLeft = plan?.daysLeftInTrial;
  const endingSoon =
    plan?.status === "TRIAL" && trialEndsAt !== null && typeof daysLeft === "number" && daysLeft <= WARNING_DAYS;
  if (!endingSoon || dismissedFor === trialEndsAt) return null;

  const planName = getPlanDefinition(resolveCurrentPlan(user)).name;
  const when = daysLeft <= 1 ? "em menos de 24 horas" : `em ${daysLeft} dias`;

  const dismiss = () => {
    saveDismissed(trialEndsAt);
    setDismissedFor(trialEndsAt);
  };

  return (
    <div role="status" className="flex items-center gap-3 border-b bg-muted/60 px-4 py-2.5 text-sm lg:px-6">
      <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <p className="min-w-0 flex-1 text-foreground">
        Seu teste grátis do {planName} termina {when}. Depois disso você volta para o Gratuito, sem cobrança.
      </p>
      <Button asChild size="sm" className="shrink-0">
        <Link to="/settings?tab=plan">Assinar agora</Link>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0 text-muted-foreground"
        onClick={dismiss}
        aria-label="Dispensar aviso"
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
