import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { Account } from "@/hooks/useAccounts";
import { useCardBills } from "@/hooks/useOpenFinance";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { formatDate } from "@/lib/utils";

interface CardBillsDialogProps {
  account: Account | null;
  onClose: () => void;
}

export function CardBillsDialog({ account, onClose }: CardBillsDialogProps) {
  return account ? <BillsContent account={account} onClose={onClose} /> : null;
}

function BillsContent({ account, onClose }: { account: Account; onClose: () => void }) {
  const { data: bills, isLoading } = useCardBills(account.id);
  const formatCurrency = useFormatCurrency();

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{account.name}</DialogTitle>
          <DialogDescription>Faturas fechadas e limite do cartão</DialogDescription>
        </DialogHeader>

        {account.availableCreditLimit != null && (
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">Limite disponível</p>
            <p className="text-lg font-semibold text-foreground">{formatCurrency(account.availableCreditLimit)}</p>
            {account.creditLimit != null && (
              <p className="text-xs text-muted-foreground">de {formatCurrency(account.creditLimit)}</p>
            )}
          </div>
        )}

        {isLoading && <Skeleton className="h-24 w-full" />}

        {!isLoading && bills?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            A fatura aparece quando o banco a fecha. Até lá, as compras ficam como pendentes nas transações.
          </p>
        )}

        <ul className="space-y-2">
          {bills?.map((bill) => (
            <li key={bill.id} className="flex items-center justify-between rounded-lg border p-3">
              <span className="text-sm text-muted-foreground">Vence em {formatDate(bill.dueDate)}</span>
              <span className="text-sm font-semibold text-foreground">{formatCurrency(bill.totalAmount)}</span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
