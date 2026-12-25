import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import { invoiceInfo, type DisplayTransaction } from "./display-transaction";

/** Fatura de uma compra no cartão, ao lado da data da compra; destacada quando o mês é outro. */
export function InvoiceInfo({ tx }: { tx: DisplayTransaction }) {
  const invoice = invoiceInfo(tx);
  if (!invoice) return null;

  return (
    <span className="mt-1 flex flex-wrap items-center gap-1.5">
      <Badge
        variant={invoice.otherMonth ? "default" : "neutral"}
        title={invoice.otherMonth ? "Conta no mês da fatura, não no da compra" : undefined}
      >
        {invoice.label}
      </Badge>
      {invoice.dueDate && <span className="num text-xs text-muted-foreground">vence em {formatDate(invoice.dueDate)}</span>}
    </span>
  );
}
