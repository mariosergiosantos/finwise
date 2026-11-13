import { Card, CardContent } from "@/components/ui/card";
import { Stat } from "@/components/data/Stat";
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
    <Card>
      <CardContent className="p-5">
        <Stat
          label="Parcelas comprometidas"
          value={formatCurrency(data.total)}
          hint={`Próximo mês: ${formatCurrency(nextMonth.amount)}`}
        />
      </CardContent>
    </Card>
  );
}
