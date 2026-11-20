import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useConsents, useUpdateConsents } from "@/hooks/usePrivacy";

type AiFeature = "import" | "insights" | "chat";

const EFFECT: Record<AiFeature, string> = {
  import:
    'Com a IA desligada, a importação não categoriza sozinha: as linhas entram como "Outros" e você classifica uma a uma.',
  insights: "Os insights são gerados pela IA a partir dos seus dados financeiros. Ative a IA para gerá-los.",
  chat: "O chat usa a IA para consultar os seus dados financeiros e responder. Ative a IA para conversar.",
};

/**
 * Pede, no ponto de uso, o consentimento de processamento por IA, que nasce desligado. Sem ele os
 * recursos pagos de IA falham ou degradam em silêncio. A ativação é sempre uma ação explícita da
 * pessoa (nada vem marcado) e pode ser desfeita em Configurações > Privacidade. Só aparece quando o
 * consentimento já foi lido e está desligado: não pisca durante o carregamento.
 */
export function AiConsentNotice({ feature, className }: { feature: AiFeature; className?: string }) {
  const { data: consents } = useConsents();
  const update = useUpdateConsents();

  if (!consents || consents.aiProcessing !== false) return null;

  return (
    <section
      role="region"
      aria-label="Consentimento de IA"
      className={cn("flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-4 py-3", className)}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="space-y-1 text-sm">
          <p className="text-foreground">{EFFECT[feature]}</p>
          <p className="text-xs text-muted-foreground">
            Ao ativar, você autoriza o uso da IA sobre esses dados. Dá para desligar quando quiser em Configurações ›
            Privacidade. Veja a{" "}
            <Link to="/privacidade" className="text-primary underline">
              Política de Privacidade
            </Link>
            .
          </p>
        </div>
      </div>
      <Button type="button" size="sm" disabled={update.isPending} onClick={() => update.mutate({ aiProcessing: true })}>
        {update.isPending ? "Ativando..." : "Ativar IA"}
      </Button>
    </section>
  );
}
