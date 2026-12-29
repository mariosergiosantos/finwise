import { EXCLUSION_REASON_LABEL } from "@/hooks/useTransactions";
import { OwnerBadge } from "@/components/OwnerBadge";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { useDataScope } from "@/hooks/useDataScope";
import { accountOptionLabel } from "@/hooks/useAccounts";
import { RefundBadge } from "./RefundBadge";
import { TransactionRowActions } from "./TransactionRowActions";
import { movesBetweenAccounts, statusBadgeLabel, statusBadgeTitle, type DisplayTransaction } from "./display-transaction";

interface TransactionCardProps {
  tx: DisplayTransaction;
  onOpen: (tx: DisplayTransaction) => void;
  onConfirm: (tx: DisplayTransaction) => void;
  onDelete: (id: string) => void;
  onRefund: (tx: DisplayTransaction) => void;
}

/**
 * Uma transação como cartão, para telas estreitas. A tabela de 6 colunas obrigava a rolar de
 * lado; aqui o essencial (descrição, valor, data, categoria e conta) cabe em duas linhas e tocar
 * no cartão abre a edição, como o clique na linha da tabela.
 */
export function TransactionCard({ tx, onOpen, onConfirm, onDelete, onRefund }: TransactionCardProps) {
  const formatCurrency = useFormatCurrency();
  const { isReadOnly } = useDataScope();
  const readOnly = isReadOnly(tx.userId);
  const editable = !readOnly && !tx.isTransfer;
  const meta = [tx.category, tx.subCategory, accountOptionLabel({ name: tx.account, type: tx.accountType })].filter(Boolean).join(" · ");

  return (
    <li className="border-b px-4 py-3 last:border-0">
      <div
        className={editable ? "cursor-pointer" : undefined}
        role={editable ? "button" : undefined}
        tabIndex={editable ? 0 : undefined}
        aria-label={editable ? `Editar ${tx.description}` : undefined}
        onClick={editable ? () => onOpen(tx) : undefined}
        onKeyDown={editable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(tx); } } : undefined}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{tx.description}</p>
            <p className="num text-xs text-muted-foreground">{formatDate(tx.purchaseDate ?? tx.date)}</p>
          </div>
          <span className={`num shrink-0 text-sm font-medium ${movesBetweenAccounts(tx) ? "text-foreground" : tx.type === "income" ? "text-positive" : "text-negative"}`}>
            {tx.type === "income" ? "+" : "−"}{formatCurrency(tx.amount)}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
          <OwnerBadge userId={tx.userId} />
          {tx.isGoalContribution
            ? <Badge variant="neutral">Aporte em meta</Badge>
            : tx.isTransfer && <Badge variant="neutral">{movesBetweenAccounts(tx) ? "Transferência" : "Investimento"}</Badge>}
          {tx.excludedFromTotals && <Badge variant="warning">Fora dos totais</Badge>}
          {tx.exclusionReason && tx.excludedFromTotals && <Badge variant="neutral" title="Motivo de não contar nos totais">{EXCLUSION_REASON_LABEL[tx.exclusionReason]}</Badge>}
          <RefundBadge tx={tx} />
          {tx.installment && <Badge variant="neutral" aria-label={`Parcela ${tx.installment}`}>{tx.installment}</Badge>}
          {tx.status !== "confirmed" && (
            <Badge variant={tx.status === "pending" ? "neutral" : "warning"} title={statusBadgeTitle(tx)}>
              {statusBadgeLabel(tx)}
            </Badge>
          )}
          {tx.needsReview && <Badge variant="warning">Sugestão da IA</Badge>}
        </div>
      </div>
      {!readOnly && (
        <div className="mt-1">
          <TransactionRowActions tx={tx} onConfirm={onConfirm} onEdit={onOpen} onDelete={onDelete} onRefund={onRefund} alwaysVisible />
        </div>
      )}
    </li>
  );
}
