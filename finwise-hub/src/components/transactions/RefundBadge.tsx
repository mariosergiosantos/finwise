import { Badge } from "@/components/ui/badge";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import type { DisplayTransaction } from "./display-transaction";

/** Selo dos dois lados de um estorno: quanto voltou, no original; de onde veio, no estorno. */
export function RefundBadge({ tx }: { tx: Pick<DisplayTransaction, "offsetAmount" | "refundRole" | "refundOf" | "accountType"> }) {
  const formatCurrency = useFormatCurrency();
  if (!tx.offsetAmount) return null;

  const onCard = tx.accountType === "credit_card";
  if (tx.refundRole === "refund") {
    // Em item de outra pessoa da família o original não vem: só o papel da linha.
    const [original, ...others] = tx.refundOf ?? [];
    const source = original ? ` de ${original.description}${others.length > 0 ? ` e mais ${others.length}` : ""}` : "";
    const label = `${onCard ? "Estorno" : "Devolução"}${source}`;
    return (
      <Badge variant="neutral" className="max-w-56" title={`${label}. Na visão por mês, não conta nos totais.`}>
        <span className="truncate">{label}</span>
      </Badge>
    );
  }
  return (
    <Badge variant="neutral" title="Valor que voltou. Na visão por mês, já está descontado dos totais.">
      {onCard ? "Estornado" : "Devolvido"} {formatCurrency(tx.offsetAmount)}
    </Badge>
  );
}
