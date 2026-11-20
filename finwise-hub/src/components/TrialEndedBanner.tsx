import { useState } from "react";
import { Link } from "react-router-dom";
import { Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

/** Por quanto tempo depois do fim o aviso aparece: depois disso é ruído, não informação. */
const SHOW_FOR_DAYS = 7;
const DAY_MS = 86_400_000;
const DISMISS_KEY = "finwise-trial-ended-banner-dismissed";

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
    // sem storage (aba anônima, bloqueio): o aviso só volta na próxima página
  }
}

/**
 * Faixa no topo do app quando o teste grátis terminou há pouco. O fim é aplicado na leitura da
 * assinatura (em silêncio): sem este aviso, as telas pagas simplesmente voltavam a ficar trancadas
 * e a pessoa não sabia por quê. Só aparece para quem voltou ao Gratuito (quem tem plano pago, de
 * si ou da família, não precisa) e some sozinha depois de uma semana.
 */
export function TrialEndedBanner() {
  const { user } = useAuth();
  const plan = user?.currentPlan;
  const trialEndsAt = plan?.trialEndsAt ?? null;
  const [dismissedFor, setDismissedFor] = useState<string | null>(readDismissed);

  if (!plan || !plan.hadTrial || !trialEndsAt) return null;
  if (plan.effectivePlanType !== "FREE" || plan.status !== "ACTIVE") return null;

  const sinceEnd = Date.now() - new Date(trialEndsAt).getTime();
  if (sinceEnd < 0 || sinceEnd > SHOW_FOR_DAYS * DAY_MS) return null;
  if (dismissedFor === trialEndsAt) return null;

  const dismiss = () => {
    saveDismissed(trialEndsAt);
    setDismissedFor(trialEndsAt);
  };

  return (
    <div role="status" className="flex items-center gap-3 border-b bg-muted/60 px-4 py-2.5 text-sm lg:px-6">
      <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <p className="min-w-0 flex-1 text-foreground">
        Seu teste grátis terminou em {new Date(trialEndsAt).toLocaleDateString("pt-BR")}. Você voltou ao plano Gratuito, sem cobrança.
      </p>
      <Button asChild size="sm" className="shrink-0">
        <Link to="/settings?tab=plan">Ver planos</Link>
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" onClick={dismiss} aria-label="Dispensar aviso">
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
