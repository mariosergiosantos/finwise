import { CalendarClock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useCommitments, useOpenFinanceConnections } from "@/hooks/useOpenFinance";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";

/** Parcelas já assumidas em cartões conectados. Só existe com banco conectado. */
export function CommitmentsCard() {
  const { connections } = useOpenFinanceConnections();
  const { data } = useCommitments(connections.length > 0);
  const formatCurrency = useFormatCurrency();

  if (!data?.total) return null;

  const [nextMonth] = data.months;

  return (
    <Card className="animate-fade-in">
      <CardContent className="p-6 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">Parcelas comprometidas</p>
          <p className="text-2xl font-bold text-foreground">{formatCurrency(data.total)}</p>
          <p className="text-xs text-muted-foreground">Próximo mês: {formatCurrency(nextMonth.amount)}</p>
        </div>
        <CalendarClock className="h-5 w-5 text-primary" />
      </CardContent>
    </Card>
  );
}
