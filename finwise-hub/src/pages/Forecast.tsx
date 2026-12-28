import { useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { EmptyState } from "@/components/data/EmptyState";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { Stat, StatRow } from "@/components/data/Stat";
import { ForecastChart } from "@/components/forecast/ForecastChart";
import { ForecastNegativeAlert } from "@/components/forecast/ForecastNegativeAlert";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FORECAST_PERIODS,
  useCashForecast,
  useIgnoreForecastItem,
  type CashForecast,
  type ForecastItem,
  type ForecastOrigin,
  type ForecastPeriod,
} from "@/hooks/useCashForecast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { isUpgradeRequiredError } from "@/lib/plan-gate";
import { cn, formatDate } from "@/lib/utils";

const ORIGIN_LABELS: Record<ForecastOrigin, string> = {
  scheduled: "Lançado",
  recurring: "Fixo",
  card_bill: "Fatura",
  installments: "Parcelas",
  detected: "Detectado",
  financing: "Financiamento",
};

const ORIGIN_HINTS: Partial<Record<ForecastOrigin, string>> = {
  scheduled: "Você já lançou com data futura",
  detected: "Cai todo mês no seu extrato, com valor parecido",
  installments: "O que já está comprometido em faturas futuras",
};

function ItemRow({ item }: { item: ForecastItem }) {
  const formatCurrency = useFormatCurrency();
  const toggle = useIgnoreForecastItem();
  const action = item.ignored ? "Voltar a contar" : "Ignorar";

  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className={cn("min-w-0 flex-1", item.ignored && "opacity-60")}>
        <p className={cn("truncate text-sm font-medium text-foreground", item.ignored && "line-through")} title={item.description}>{item.description}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="num">{formatDate(item.date)}</span>
          <Badge variant="neutral" title={ORIGIN_HINTS[item.origin]}>{ORIGIN_LABELS[item.origin]}</Badge>
          {item.partial && <span>parcial, ainda recebe compras</span>}
        </p>
      </div>
      <span className={cn("num shrink-0 text-sm font-medium", item.ignored ? "text-muted-foreground" : item.type === "income" ? "text-positive" : "text-negative")}>
        {item.type === "income" ? "+" : "−"}{formatCurrency(item.amount)}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="shrink-0"
        aria-label={`${action}: ${item.description}, ${formatDate(item.date)}`}
        disabled={toggle.isPending}
        onClick={() => toggle.mutate({ itemKey: item.key, ignored: !item.ignored })}
      >
        {action}
      </Button>
    </li>
  );
}

function ForecastContent({ forecast }: { forecast: CashForecast }) {
  const formatCurrency = useFormatCurrency();
  const { days, items, averageMonthlySpending: average, cardsWithoutCycle } = forecast;
  const last = days[days.length - 1];
  const expected = last.realistic ?? last.certain;
  const sum = (type: ForecastItem["type"]) =>
    items.filter((item) => item.type === type && !item.ignored).reduce((total, item) => total + item.amount, 0);

  return (
    <>
      <section className="space-y-5">
        <Stat
          size="hero"
          label={`Saldo previsto em ${formatDate(last.date)}`}
          value={formatCurrency(expected)}
          tone={expected < 0 ? "negative" : "default"}
          hint={last.realistic === null
            ? "Só com os compromissos conhecidos. Com 30 dias de histórico, entra também o gasto do dia a dia."
            : `Com os gastos do dia a dia. Só com os compromissos: ${formatCurrency(last.certain)}`}
        />
        <ForecastNegativeAlert forecast={forecast} />
        <StatRow>
          <Stat label="Saldo hoje" value={formatCurrency(forecast.startBalance)} hint="Contas, sem cartão nem investimentos" />
          <Stat label="A receber" value={formatCurrency(sum("income"))} />
          <Stat label="A pagar" value={formatCurrency(sum("expense"))} />
          {average && (
            <Stat
              label="Gasto médio por mês"
              value={formatCurrency(average.accounts + average.cards)}
              hint="Fora o que já está na lista"
            />
          )}
        </StatRow>
      </section>

      <Card>
        <CardHeader><CardTitle>Saldo dia a dia</CardTitle></CardHeader>
        <CardContent><ForecastChart days={days} /></CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>O que entra e sai</CardTitle>
          <p className="text-sm text-muted-foreground">Ignorar tira o item da previsão em todas as datas dele. Na fatura, só a daquele mês.</p>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <EmptyState
              title="Nada previsto neste período"
              description="Cadastre lançamentos fixos ou espere três meses de extrato: o que se repete todo mês aparece aqui sozinho."
              className="py-6"
            />
          ) : (
            <ul className="divide-y">
              {items.map((item, index) => <ItemRow key={`${item.key}-${item.date}-${index}`} item={item} />)}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="space-y-1 text-xs text-muted-foreground">
        {cardsWithoutCycle.length > 0 && (
          <p>Fora da previsão por falta do dia de vencimento: {cardsWithoutCycle.join(", ")}. No cartão manual, informe os dias em Contas.</p>
        )}
        <p>É uma estimativa. Transferências entre contas, aplicações e receitas eventuais não entram. A fatura de um cartão que não está no app só entra se o pagamento se repetir todo mês.</p>
      </div>
    </>
  );
}

export default function Forecast() {
  const [period, setPeriod] = useState<ForecastPeriod>(30);
  const { data, isLoading, error, refetch } = useCashForecast(period);

  if (isUpgradeRequiredError(error)) {
    return (
      <AppLayout title="Previsão" subtitle="Se o saldo aguenta os próximos dias, com o que já está comprometido">
        <UpgradeRequiredCard
          title="Previsão de caixa"
          description="Esta funcionalidade requer um plano superior. Faça upgrade para ver se o saldo aguenta até o fim do mês, com as faturas, os fixos e o que se repete no seu extrato."
        />
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Previsão" subtitle="Se o saldo aguenta os próximos dias, com o que já está comprometido">
      <div className="space-y-6">
        <div role="group" aria-label="Período da previsão" className="flex gap-1">
          {FORECAST_PERIODS.map((days) => (
            <Button key={days} type="button" size="sm" variant={days === period ? "secondary" : "ghost"} aria-pressed={days === period} onClick={() => setPeriod(days)}>
              {days} dias
            </Button>
          ))}
        </div>
        {isLoading ? (
          <div className="space-y-6" aria-label="Carregando previsão">
            <Skeleton className="h-24 w-72 max-w-full" />
            <Skeleton className="h-[320px] w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : data && !data.hasCashAccount ? (
          <EmptyState
            title="Nenhuma conta com saldo para prever"
            description="A previsão parte do dinheiro em conta corrente, poupança ou carteira. Cadastre uma conta ou escolha outra visão da família."
          />
        ) : data ? (
          <ForecastContent forecast={data} />
        ) : (
          <QueryErrorState title="Não foi possível carregar a previsão" onRetry={() => refetch()} />
        )}
      </div>
    </AppLayout>
  );
}
