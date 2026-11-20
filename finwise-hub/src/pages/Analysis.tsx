import { yearOptions } from "@/lib/period";
import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Stat } from "@/components/data/Stat";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { BreakdownDonut } from "@/components/data/BreakdownDonut";
import { chartTheme, seriesColor } from "@/lib/chart-theme";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { AlertCircle, ArrowDownRight, ArrowUpRight, Pencil } from "lucide-react";
import { useAnalyticsOverview, type AnalyticsOverview, type IncomeBucket, type SavingsOpportunity } from "@/hooks/useAnalytics";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { IncomePlanDialog } from "@/components/analysis/IncomePlanDialog";
import { isUpgradeRequiredError } from "@/lib/plan-gate";
import { BUCKET_LABELS } from "@/lib/income-plan";
import { cn } from "@/lib/utils";

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

// As fatias são categorias (identidade): paleta de séries em ordem fixa, não cores de estado.
const BUCKET_COLOR: Record<IncomeBucket['key'], string> = {
  essential: seriesColor(0),
  lifestyle: seriesColor(1),
  future: seriesColor(2),
};

type FormatCurrency = (value: number) => string;

function bucketStatusText(bucket: IncomeBucket, formatCurrency: FormatCurrency) {
  const gap = Math.abs(bucket.targetAmount - bucket.amount);
  if (bucket.key === 'future') {
    return bucket.status === 'ok'
      ? { text: 'Meta da fatia atingida', tone: 'text-positive' }
      : { text: `Faltam ${formatCurrency(gap)}`, tone: 'text-negative' };
  }
  return bucket.status === 'ok'
    ? { text: `Sobram ${formatCurrency(gap)}`, tone: 'text-muted-foreground' }
    : { text: `${formatCurrency(gap)} acima do plano`, tone: 'text-negative' };
}

function BucketRow({ bucket, formatCurrency }: { bucket: IncomeBucket; formatCurrency: FormatCurrency }) {
  const status = bucketStatusText(bucket, formatCurrency);
  return (
    <div className="space-y-1.5" data-testid={`bucket-${bucket.key}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: BUCKET_COLOR[bucket.key] }} />
          {BUCKET_LABELS[bucket.key]}
        </p>
        <p className="num text-sm text-foreground">
          <span className="font-semibold">{bucket.percent}%</span>
          <span className="text-muted-foreground"> de {bucket.targetPct}% · {formatCurrency(bucket.amount)}</span>
        </p>
      </div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.min(bucket.percent, 100)}%`, backgroundColor: BUCKET_COLOR[bucket.key] }}
        />
        <div
          aria-hidden
          className="absolute top-0 h-full w-0.5 bg-foreground/70"
          style={{ left: `${Math.min(bucket.targetPct, 100)}%` }}
        />
      </div>
      <p className={cn('num text-xs', status.tone)}>{status.text}</p>
    </div>
  );
}

function PlanBlock({ overview, isLoading, formatCurrency }: { overview?: AnalyticsOverview; isLoading: boolean; formatCurrency: FormatCurrency }) {
  const [editing, setEditing] = useState(false);
  const plan = overview?.plan;
  const hasIncome = (overview?.totalIncome ?? 0) > 0;
  const unclassified = overview?.unclassified;
  const editable = unclassified?.categories.filter(c => c.id && !c.isSystem) ?? [];
  const needsSubcategory = unclassified?.categories.filter(c => !c.id || c.isSystem) ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-2">
        <div>
          <CardTitle>Estou no plano?</CardTitle>
          {plan && (
            <p className="mt-1 text-xs text-muted-foreground">
              Seu plano: <span className="num font-medium text-foreground">{plan.essentialPct}-{plan.lifestylePct}-{plan.futurePct}</span>
              {' '}(Essencial, Estilo de vida, Futuro)
            </p>
          )}
        </div>
        {plan && (
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5" /> Editar plano
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : !hasIncome ? (
          <div className="flex h-24 items-center justify-center text-center text-sm text-muted-foreground">
            Nenhuma receita registrada neste mês. A divisão da renda precisa das receitas para calcular as fatias.
          </div>
        ) : (
          <div className="space-y-5">
            {overview!.buckets.map(bucket => (
              <BucketRow key={bucket.key} bucket={bucket} formatCurrency={formatCurrency} />
            ))}
            <p className="text-xs text-muted-foreground">
              Futuro soma os gastos em categorias do tipo Futuro, os aportes em metas e o que foi transferido para contas de investimento.
            </p>
            {unclassified && unclassified.amount > 0 && (
              <div className="space-y-1.5 rounded-md border border-warning/40 bg-warning/5 p-3 text-sm" role="note">
                <p className="flex items-center gap-1.5 font-medium text-foreground">
                  <AlertCircle className="h-4 w-4 shrink-0 text-warning" />
                  <span className="num">{formatCurrency(unclassified.amount)}</span> sem tipo ficaram fora das fatias
                </p>
                {editable.length > 0 && (
                  <p className="text-muted-foreground">
                    {editable.map(c => c.name).join(', ')}:{' '}
                    <Link to="/settings?tab=personalization" className="font-medium text-foreground underline underline-offset-2">
                      definir o tipo da categoria
                    </Link>
                  </p>
                )}
                {needsSubcategory.length > 0 && (
                  <p className="text-muted-foreground">
                    {needsSubcategory.map(c => c.name).join(', ')}:{' '}
                    <Link to="/transactions" className="font-medium text-foreground underline underline-offset-2">
                      escolher a subcategoria das transações
                    </Link>
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
      {plan && <IncomePlanDialog open={editing} onOpenChange={setEditing} plan={plan} />}
    </Card>
  );
}

function ChangesBlock({ overview, isLoading, formatCurrency }: { overview?: AnalyticsOverview; isLoading: boolean; formatCurrency: FormatCurrency }) {
  const changes = overview?.changes;
  const categoryData = useMemo(
    () => (overview?.spendingByCategory ?? []).map(d => ({ name: d.category, value: d.amount })),
    [overview],
  );
  const subCategoryData = useMemo(
    () => (overview?.topSubcategories ?? []).map(d => ({ name: d.subcategory, value: d.amount })),
    [overview],
  );

  const hint = changes && changes.previousAverage !== null && changes.deltaPercent !== null
    ? `${changes.deltaPercent > 0 ? '+' : ''}${changes.deltaPercent}% vs. média de ${changes.monthsCompared} ${changes.monthsCompared === 1 ? 'mês anterior' : 'meses anteriores'} (${formatCurrency(changes.previousAverage)})`
    : 'Sem meses anteriores para comparar';

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>O que mudou</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <Stat
          size="hero"
          label="Total de gastos no mês"
          value={formatCurrency(overview?.totalSpent ?? 0)}
          hint={hint}
          loading={isLoading}
        />

        {!isLoading && (changes?.categories.length ?? 0) > 0 && (
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2" aria-label="Maiores variações por categoria">
            {changes!.categories.map(change => {
              const up = change.delta > 0;
              const Icon = up ? ArrowUpRight : ArrowDownRight;
              return (
                <li key={change.category} className="flex items-center justify-between gap-3 border-b border-border/60 py-1.5 text-sm">
                  <span className="truncate text-foreground">{change.category}</span>
                  <span className={cn('num flex shrink-0 items-center gap-1', up ? 'text-negative' : 'text-positive')}>
                    <Icon className="h-3.5 w-3.5" aria-label={up ? 'Subiu' : 'Caiu'} />
                    {up ? '+' : '−'}{formatCurrency(Math.abs(change.delta))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Gastos por categoria</p>
            <div className="min-h-[300px] w-full">
              {isLoading ? (
                <Skeleton className="h-[300px] w-full" />
              ) : categoryData.length > 0 ? (
                <BreakdownDonut data={categoryData} formatValue={formatCurrency} label="Gastos por categoria" />
              ) : (
                <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">
                  Nenhum gasto encontrado neste período
                </div>
              )}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Top subcategorias</p>
            <div className="h-[300px] w-full">
              {isLoading ? (
                <Skeleton className="h-full w-full" />
              ) : subCategoryData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart layout="vertical" data={subCategoryData} margin={{ left: 40, right: 20 }}>
                    <CartesianGrid horizontal={false} stroke={chartTheme.grid} />
                    <XAxis type="number" hide />
                    <YAxis
                      dataKey="name"
                      type="category"
                      tick={{ ...chartTheme.tick, fill: 'hsl(var(--foreground))' }}
                      width={100}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(value: number) => formatCurrency(value)}
                      cursor={{ fill: chartTheme.cursor }}
                      contentStyle={{
                        background: 'hsl(var(--popover))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="value" fill={chartTheme.series[0]} radius={[0, 4, 4, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                  Nenhuma subcategoria identificada
                </div>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function opportunityText(item: SavingsOpportunity, formatCurrency: FormatCurrency) {
  if (item.kind === 'subscription_increased') {
    return { title: `${item.name} aumentou`, detail: `de ${formatCurrency(item.previousAmount)} para ${formatCurrency(item.amount)}`, to: '/transactions' };
  }
  if (item.kind === 'subscription_duplicate') {
    return { title: `${item.name} cobrada em duplicidade`, detail: `duas cobranças de ${formatCurrency(item.amount)} em menos de 20 dias`, to: '/transactions' };
  }
  return { title: `Orçamento de ${item.name} estourado`, detail: `${formatCurrency(item.excess)} acima do limite de ${formatCurrency(item.budgetLimit)}`, to: '/budgets' };
}

function SavingsBlock({ overview, isLoading, formatCurrency }: { overview?: AnalyticsOverview; isLoading: boolean; formatCurrency: FormatCurrency }) {
  const items = overview?.savingsOpportunities ?? [];
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>Onde economizar</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <div className="space-y-3 p-5 pt-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : items.length > 0 ? (
          <ul className="divide-y border-t">
            {items.map((item, index) => {
              const text = opportunityText(item, formatCurrency);
              return (
                <li key={`${item.kind}-${item.name}-${index}`}>
                  <Link to={text.to} className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-muted/50">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{text.title}</p>
                      <p className="num text-xs text-muted-foreground">{text.detail}</p>
                    </div>
                    <AlertCircle className="h-4 w-4 shrink-0 text-warning" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="px-5 pb-8 pt-2 text-center text-sm text-muted-foreground">
            Nada fora do padrão neste mês: nenhuma assinatura subiu ou duplicou e nenhum orçamento estourou.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function Analysis() {
  const formatCurrency = useFormatCurrency();
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().getMonth().toString());
  const [selectedYear, setSelectedYear] = useState<string>(new Date().getFullYear().toString());

  const month = Number(selectedMonth) + 1;
  const year = Number(selectedYear);

  const { data: overview, isLoading, error, refetch, isFetching } = useAnalyticsOverview(month, year);

  // A tela inteira é uma feature paga (Análises Avançadas). Sem tratar o erro, `overview`
  // ficava undefined no 402 e todo card renderizava o mesmo "vazio" de quem não tem gasto
  // ou receita nenhuma — enganoso pra quem tem transações reais no período.
  if (isUpgradeRequiredError(error)) {
    return (
      <AppLayout title="Análise Financeira" subtitle="Seu mês contra o seu plano, o que mudou e onde economizar">
        <UpgradeRequiredCard
          title="Análise disponível nos planos pagos"
          description="Esta funcionalidade requer um plano superior. Faça upgrade para dividir sua renda do seu jeito (50-30-20 ou a divisão que fizer sentido para você), ver o que mudou no mês e onde economizar."
        />
      </AppLayout>
    );
  }

  // Qualquer outra falha (servidor fora do ar, rede): diz que não carregou, em vez de deixar
  // os cards vazios ou em skeleton para sempre.
  if (error && !overview) {
    return (
      <AppLayout title="Análise Financeira" subtitle="Seu mês contra o seu plano, o que mudou e onde economizar">
        <QueryErrorState
          title="Não foi possível carregar a análise"
          onRetry={() => refetch()}
          retrying={isFetching}
        />
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Análise Financeira" subtitle="Seu mês contra o seu plano, o que mudou e onde economizar">
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-end gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Mês</Label>
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className="h-9 w-[150px]">
                <SelectValue placeholder="Mês" />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m, i) => (
                  <SelectItem key={i} value={i.toString()}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Ano</Label>
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="h-9 w-[100px]">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                {yearOptions().map(y => (
                  <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <PlanBlock overview={overview} isLoading={isLoading} formatCurrency={formatCurrency} />
        <ChangesBlock overview={overview} isLoading={isLoading} formatCurrency={formatCurrency} />
        <SavingsBlock overview={overview} isLoading={isLoading} formatCurrency={formatCurrency} />
      </div>
    </AppLayout>
  );
}
