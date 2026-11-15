import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import type { CreditCardOverview } from "@/hooks/useAccounts";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { formatDate } from "@/lib/utils";

interface CreditCardDetailsProps {
  overview: CreditCardOverview;
  onShowBills: () => void;
}

/** "2026-12" -> "dezembro de 2026". Meio-dia local evita virar o mês pelo fuso. */
function monthLabel(month: string): string {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

/**
 * Corpo do cartão na tela de Contas. Separa o que o valor antigo misturava: limite
 * utilizado, fatura em aberto (estimada) e a última fatura fechada pelo banco.
 */
export function CreditCardDetails({ overview, onShowBills }: CreditCardDetailsProps) {
  const formatCurrency = useFormatCurrency();

  if (!overview.connected) {
    return (
      <div>
        <p className="text-xs text-muted-foreground">Gasto acumulado</p>
        <p className="num text-xl font-semibold tracking-tight text-foreground">{formatCurrency(overview.outstanding)}</p>
        <p className="mt-1 text-xs text-muted-foreground">Cartão manual: soma das compras lançadas. Conecte o banco para ver limite e faturas.</p>
      </div>
    );
  }

  const hasLimit = overview.creditLimit !== null && overview.creditLimit > 0;
  const usedPct = hasLimit ? Math.min(100, Math.round((overview.usedLimit / (overview.creditLimit as number)) * 100)) : 0;

  return (
    <div className="space-y-4">
      {hasLimit ? (
        <div>
          <p className="text-xs text-muted-foreground">Limite utilizado</p>
          <p className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="num text-xl font-semibold tracking-tight text-foreground">{formatCurrency(overview.usedLimit)}</span>
            <span className="text-xs text-muted-foreground">de {formatCurrency(overview.creditLimit as number)}</span>
          </p>
          <Progress
            value={usedPct}
            className="mt-2 h-1.5"
            aria-label="Limite utilizado"
            aria-valuetext={`${usedPct}% do limite`}
          />
          {overview.availableCreditLimit !== null && (
            <p className="mt-1 text-xs text-muted-foreground">Disponível {formatCurrency(overview.availableCreditLimit)}</p>
          )}
        </div>
      ) : (
        <div>
          <p className="text-xs text-muted-foreground">Total em aberto</p>
          <p className="num text-xl font-semibold tracking-tight text-foreground">{formatCurrency(overview.outstanding)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Limite não informado pelo banco</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 border-t pt-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Fatura em aberto <Badge variant="neutral">parcial</Badge>
          </p>
          {overview.openBill && (
            <>
              <p className="num text-sm font-medium text-foreground">{formatCurrency(overview.openBill.estimatedAmount)}</p>
              <p className="text-xs text-muted-foreground">{monthLabel(overview.openBill.month)}</p>
            </>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Última fatura fechada</p>
          {overview.lastClosedBill ? (
            <>
              <p className="num text-sm font-medium text-foreground">{formatCurrency(overview.lastClosedBill.totalAmount)}</p>
              <p className="text-xs text-muted-foreground">vence {formatDate(overview.lastClosedBill.dueDate)}</p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">Nenhuma fatura fechada ainda</p>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Fatura em aberto é uma estimativa pelas compras sincronizadas; o banco informa o valor final quando a fatura fecha.
      </p>

      <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={onShowBills}>
        Ver faturas
      </Button>
    </div>
  );
}
