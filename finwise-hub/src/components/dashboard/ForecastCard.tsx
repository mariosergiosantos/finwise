import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Stat } from "@/components/data/Stat";
import { ForecastNegativeAlert } from "@/components/forecast/ForecastNegativeAlert";
import { useCashForecast } from "@/hooks/useCashForecast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";

/** Resumo da previsão no Dashboard. Sem plano, com erro ou sem conta de dinheiro não aparece: a página explica. */
export function ForecastCard() {
  const { data, isLoading } = useCashForecast();
  const formatCurrency = useFormatCurrency();
  const last = data?.days[data.days.length - 1];
  if (!isLoading && !data?.hasCashAccount) return null;

  return (
    <Card role="region" aria-label="Previsão de caixa">
      <CardContent className="space-y-3 p-5">
        <Stat
          label="Saldo previsto em 30 dias"
          loading={isLoading}
          value={last && formatCurrency(last.realistic ?? last.certain)}
          tone={last && (last.realistic ?? last.certain) < 0 ? "negative" : "default"}
          hint={last && (last.realistic === null ? "Só com os compromissos conhecidos" : `Só com os compromissos: ${formatCurrency(last.certain)}`)}
        />
        {data && <ForecastNegativeAlert forecast={data} />}
        <Link to="/forecast" className="inline-block text-sm font-medium text-primary hover:underline">Ver previsão</Link>
      </CardContent>
    </Card>
  );
}
