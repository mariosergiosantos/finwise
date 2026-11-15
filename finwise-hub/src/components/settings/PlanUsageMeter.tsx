import { Link } from "react-router-dom";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { usePlanUsage } from "@/hooks/usePlanUsage";
import { useAuth } from "@/hooks/useAuth";
import type { UsageStatus } from "@/lib/plan-usage";

const BAR_CLASS: Record<UsageStatus, string> = {
  ok: "[&>div]:bg-primary",
  near: "[&>div]:bg-warning",
  full: "[&>div]:bg-negative",
};

const HINT: Record<UsageStatus, string | null> = {
  ok: null,
  near: "Está chegando no limite.",
  full: "Limite atingido.",
};

/**
 * "32 de 50" com uma barra, para cada recurso que o plano limita. Sem isso o limite só aparecia
 * como erro, no momento em que a pessoa já estava tentando salvar. Em plano sem limites numéricos
 * (Pro, Família) não renderiza nada.
 */
export function PlanUsageMeter({ className }: { className?: string }) {
  const { rows } = usePlanUsage();
  if (rows.length === 0) return null;

  return (
    <div className={cn("rounded-lg border p-4", className)}>
      <p className="text-sm font-medium text-foreground">Seu uso do plano</p>
      <ul className="mt-3 space-y-3">
        {rows.map((row) => (
          <li key={row.featureKey}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-muted-foreground">{row.label}</span>
              <span className="num font-medium text-foreground">
                {row.used} de {row.limit}
              </span>
            </div>
            <Progress
              value={row.ratio * 100}
              className={cn("mt-1.5 h-1.5", BAR_CLASS[row.status])}
              aria-label={`${row.label}: ${row.used} de ${row.limit}`}
            />
            {HINT[row.status] && (
              <p className={cn("mt-1 text-xs", row.status === "full" ? "text-negative" : "text-muted-foreground")}>
                {HINT[row.status]}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Aviso curto na tela de Transações quando o limite mensal está perto ou acabou, antes de o
 * "Erro ao salvar" aparecer. Só olha as transações; o resto está em Configurações > Plano.
 */
export function TransactionsLimitHint() {
  const { rows } = usePlanUsage();
  const { user } = useAuth();
  const row = rows.find((item) => item.featureKey === "transactions_per_month");
  if (!row || row.status === "ok") return null;

  // O texto nao assume o plano: quem tem limite numerico pode estar no Gratuito ou em outro.
  const planName = user?.currentPlan?.planName ?? "Gratuito";

  return (
    <p role="status" className="text-sm text-muted-foreground">
      {row.status === "full"
        ? `Você usou as ${row.limit} transações deste mês do plano ${planName}. `
        : `Você usou ${row.used} das ${row.limit} transações deste mês do plano ${planName}. `}
      <Link to="/settings?tab=plan" className="text-primary underline">
        Ver planos
      </Link>
    </p>
  );
}
