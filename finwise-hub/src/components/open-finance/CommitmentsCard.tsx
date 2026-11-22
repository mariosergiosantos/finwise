import { Card, CardContent } from "@/components/ui/card";
import { Stat } from "@/components/data/Stat";
import { useCommitments, useOpenFinanceConnections } from "@/hooks/useOpenFinance";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";

const MONTH_NAMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2027-01" -> "jan/2027" */
function monthLabel(month: string): string {
  const [year, number] = month.split("-");
  return `${MONTH_NAMES[Number(number) - 1]}/${year}`;
}

/**
 * Parcelas já assumidas em cartões conectados, só as que vêm DEPOIS da fatura em aberto de cada
 * cartão (a em aberto já está na estimativa dela). Só existe com banco conectado.
 */
export function CommitmentsCard() {
  const { connections } = useOpenFinanceConnections();
  const { data } = useCommitments(connections.length > 0);
  const formatCurrency = useFormatCurrency();

  if (!data?.total) return null;

  const [firstMonth] = data.months;

  return (
    <Card>
      <CardContent className="p-5">
        <Stat
          label="Parcelas comprometidas"
          value={formatCurrency(data.total)}
          hint={`Depois das faturas em aberto, a partir de ${monthLabel(firstMonth.month)}: ${formatCurrency(firstMonth.amount)}`}
        />
      </CardContent>
    </Card>
  );
}
