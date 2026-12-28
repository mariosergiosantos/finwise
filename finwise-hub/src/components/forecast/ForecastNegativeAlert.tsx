import { AlertCircle } from "lucide-react";
import type { CashForecast } from "@/hooks/useCashForecast";
import { formatDate } from "@/lib/utils";

/** O dia em que o saldo ficaria negativo. A linha dos compromissos é a mais grave: vem primeiro. */
export function ForecastNegativeAlert({ forecast }: { forecast: CashForecast }) {
  const { certain, realistic } = forecast.negativeOn;
  if (!certain && !realistic) return null;

  const alreadyNegative = forecast.startBalance < 0 && certain === forecast.days[0].date;

  return (
    <div role="status" className="flex items-start gap-2 text-sm text-negative">
      <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-0.5">
        {alreadyNegative && <p>O saldo já está negativo hoje.</p>}
        {certain && !alreadyNegative && <p>Só com os compromissos, o saldo fica negativo em {formatDate(certain)}.</p>}
        {realistic && realistic !== certain && <p>Com os gastos do dia a dia, o saldo fica negativo em {formatDate(realistic)}.</p>}
      </div>
    </div>
  );
}
