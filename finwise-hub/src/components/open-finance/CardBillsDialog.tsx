import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { Account } from "@/hooks/useAccounts";
import { useCardBills, type CardBill } from "@/hooks/useOpenFinance";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { chartTheme, formatAxisValue } from "@/lib/chart-theme";
import { formatDate } from "@/lib/utils";

interface CardBillsDialogProps {
  account: Account | null;
  onClose: () => void;
}

interface BillPoint {
  label: string;
  dueDate: string;
  totalAmount: number;
  minimumPayment: number | null;
}

/** "2026-11-03" -> "nov/26". Meio-dia local evita virar o mês pelo fuso. */
function shortMonth(dueDate: string): string {
  const date = new Date(`${dueDate.slice(0, 10)}T12:00:00`);
  const month = date.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  return `${month}/${String(date.getFullYear()).slice(2)}`;
}

/** A API devolve da mais recente para a mais antiga; o gráfico lê da esquerda para a direita. */
function toChronological(bills: CardBill[]): BillPoint[] {
  return [...bills]
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .map((bill) => ({ label: shortMonth(bill.dueDate), dueDate: bill.dueDate, totalAmount: bill.totalAmount, minimumPayment: bill.minimumPayment }));
}

export function CardBillsDialog({ account, onClose }: CardBillsDialogProps) {
  return account ? <BillsContent account={account} onClose={onClose} /> : null;
}

function BillsContent({ account, onClose }: { account: Account; onClose: () => void }) {
  const { data: bills, isLoading } = useCardBills(account.id);
  const formatCurrency = useFormatCurrency();
  const points = toChronological(bills ?? []);

  const BillTooltip = ({ active, payload }: { active?: boolean; payload?: Array<{ payload: BillPoint }> }) => {
    if (!active || !payload?.length) return null;
    const point = payload[0].payload;
    return (
      <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-none">
        <p className="font-medium text-foreground">{formatCurrency(point.totalAmount)}</p>
        <p className="text-muted-foreground">Vence em {formatDate(point.dueDate)}</p>
        {point.minimumPayment != null && (
          <p className="text-muted-foreground">Mínimo {formatCurrency(point.minimumPayment)}</p>
        )}
      </div>
    );
  };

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

        {isLoading && <Skeleton className="h-48 w-full" />}

        {!isLoading && points.length === 0 && (
          <p className="text-sm text-muted-foreground">
            A fatura aparece quando o banco a fecha. Até lá, as compras ficam como pendentes nas transações.
          </p>
        )}

        {!isLoading && points.length > 0 && (
          <>
            <div role="img" aria-label="Histórico de faturas fechadas" className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={points} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barCategoryGap="28%">
                  <CartesianGrid vertical={false} stroke={chartTheme.grid} />
                  <XAxis dataKey="label" tick={chartTheme.tick} tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis tick={chartTheme.tick} tickLine={false} axisLine={false} width={44} tickFormatter={formatAxisValue} />
                  <Tooltip content={<BillTooltip />} cursor={{ fill: chartTheme.cursor }} />
                  <Bar dataKey="totalAmount" name="Fatura" fill={chartTheme.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Mesmos dados do gráfico para leitor de tela. */}
            <table className="sr-only" aria-label="Faturas fechadas">
              <thead>
                <tr>
                  <th scope="col">Vencimento</th>
                  <th scope="col">Valor</th>
                  <th scope="col">Pagamento mínimo</th>
                </tr>
              </thead>
              <tbody>
                {points.map((point) => (
                  <tr key={point.dueDate}>
                    <td>{formatDate(point.dueDate)}</td>
                    <td>{formatCurrency(point.totalAmount)}</td>
                    <td>{point.minimumPayment != null ? formatCurrency(point.minimumPayment) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
