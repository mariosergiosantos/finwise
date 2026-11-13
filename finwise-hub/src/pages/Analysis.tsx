import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat } from "@/components/data/Stat";
import { chartTheme, seriesColor, formatAxisValue } from "@/lib/chart-theme";
import { formatDate } from "@/lib/utils";
import { useFormatCurrency, useValuesVisibility } from "@/hooks/useValuesVisibility";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from "recharts";
import { useState, useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle2, XCircle } from "lucide-react";
import { useAnalyticsOverview } from "@/hooks/useAnalytics";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { isUpgradeRequiredError } from "@/lib/plan-gate";

const HEALTH_STATUS_CONFIG = {
  excellent: { label: 'Excelente', className: 'text-positive' },
  good:      { label: 'Boa',       className: 'text-foreground' },
  warning:   { label: 'Atenção',   className: 'text-warning'  },
  critical:  { label: 'Crítica',   className: 'text-negative' },
};

export default function Analysis() {
  const formatCurrency = useFormatCurrency();
  const { hidden } = useValuesVisibility();
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().getMonth().toString());
  const [selectedYear, setSelectedYear] = useState<string>(new Date().getFullYear().toString());

  const month = Number(selectedMonth) + 1;
  const year = Number(selectedYear);

  const { data: overview, isLoading, error } = useAnalyticsOverview(month, year);

  // A tela inteira e uma feature paga (Analises Avancadas). Sem tratar o erro, `overview`
  // ficava undefined no 402 e todo card renderizava o mesmo "vazio" de quem nao tem gasto
  // ou receita nenhuma — enganoso pra quem tem transacoes reais no periodo. Mostra um
  // convite pra upgrade em vez de fingir que nao ha dados.
  const requiresUpgrade = isUpgradeRequiredError(error);

  // Map backend arrays to { name, value } for Recharts
  const categoryData = useMemo(
    () => (overview?.spendingByCategory ?? []).map(d => ({ name: d.category, value: d.amount })),
    [overview]
  );
  const subCategoryData = useMemo(
    () => (overview?.topSubcategories ?? []).map(d => ({ name: d.subcategory, value: d.amount })),
    [overview]
  );
  const institutionData = useMemo(
    () => (overview?.spendingByInstitution ?? []).map(d => ({ name: d.institution, value: d.amount })),
    [overview]
  );

  const rule = overview?.financialRule;
  const health = overview?.healthGoal;
  const hasIncome = (rule?.totalIncome ?? 0) > 0;

  if (requiresUpgrade) {
    return (
      <AppLayout title="Análise Financeira" subtitle="Insights detalhados dos seus gastos e instituições">
        <UpgradeRequiredCard
          title="Análise disponível nos planos pagos"
          description="Esta funcionalidade requer um plano superior. Faça upgrade para desbloquear a Regra 50-30-20, SaaS Hunter, acurácia de orçamento e os gráficos de gastos."
        />
      </AppLayout>
    );
  }

  const tooltipStyle = {
    background: 'hsl(var(--popover))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '6px',
    fontSize: '12px',
  };

  // As três faixas da regra são categorias (identidade), por isso usam a paleta de
  // séries em ordem fixa e não as cores de estado (verde/âmbar/vermelho).
  const ruleBands = rule
    ? [
        { label: 'Essencial', target: 50, percent: rule.essentialPercent, amount: rule.essential, color: seriesColor(0) },
        { label: 'Lifestyle', target: 30, percent: rule.lifestylePercent, amount: rule.lifestyle, color: seriesColor(1) },
        { label: 'Financeiro', target: 20, percent: rule.savingsPercent, amount: rule.savings, color: seriesColor(2) },
      ]
    : [];

  return (
    <AppLayout title="Análise Financeira" subtitle="Insights detalhados dos seus gastos e instituições">
      <div className="space-y-8">

        <div className="flex flex-wrap items-end justify-between gap-4">
          <Stat
            size="hero"
            label="Total de gastos no período"
            value={formatCurrency(overview?.totalSpent ?? 0)}
            loading={isLoading}
          />
          <div className="flex items-end gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Mês</Label>
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="h-9 w-[150px]">
                  <SelectValue placeholder="Mês" />
                </SelectTrigger>
                <SelectContent>
                  {['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'].map((m, i) => (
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
                  {[2024, 2025, 2026].map(y => (
                    <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* ── REGRA 50-30-20 + META DE SAÚDE ───────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="md:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle>Saúde Financeira (Regra 50-30-20)</CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : hasIncome && rule ? (
                <div className="space-y-6">
                  <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
                    {ruleBands.map(({ label, percent, color }, i) => (
                      <div
                        key={label}
                        className="h-full"
                        style={{
                          width: `${Math.min(
                            percent,
                            Math.max(0, 100 - ruleBands.slice(0, i).reduce((sum, band) => sum + band.percent, 0)),
                          )}%`,
                          backgroundColor: color,
                        }}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    {ruleBands.map(({ label, target, percent, amount, color }) => (
                      <div key={label}>
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                          {label} ({target}%)
                        </p>
                        <p className="num mt-1 text-2xl font-semibold tracking-tight text-foreground">{percent}%</p>
                        <p className="num text-xs text-muted-foreground">{formatCurrency(amount)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="h-24 flex items-center justify-center text-center text-sm text-muted-foreground">
                  Nenhuma receita registrada para este período — a regra 50-30-20 requer receitas para calcular os percentuais.
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Meta de Saúde</CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : !hasIncome || !health ? (
                <div className="flex items-center justify-center h-24">
                  <p className="text-sm text-muted-foreground text-center">
                    Registre receitas para avaliar sua saúde financeira.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-end justify-between">
                    <div>
                      <p className={`num text-4xl font-semibold tracking-tight ${HEALTH_STATUS_CONFIG[health.status].className}`}>
                        {health.score}
                      </p>
                      <p className="text-xs text-muted-foreground">de 100</p>
                    </div>
                    <span className={`text-sm font-medium ${HEALTH_STATUS_CONFIG[health.status].className}`}>
                      {HEALTH_STATUS_CONFIG[health.status].label}
                    </span>
                  </div>
                  <div className="space-y-2 border-t pt-4 text-sm">
                    {[
                      { ok: health.details.essentialOk, label: 'Essencial ≤ 50%' },
                      { ok: health.details.lifestyleOk, label: 'Lifestyle ≤ 30%' },
                      { ok: health.details.savingsOk,   label: 'Economia ≥ 20%'  },
                    ].map(({ ok, label }) => (
                      <div key={label} className="flex items-center gap-2">
                        {ok
                          ? <CheckCircle2 className="h-4 w-4 text-positive shrink-0" aria-label="Atingida" />
                          : <XCircle className="h-4 w-4 text-negative shrink-0" aria-label="Não atingida" />
                        }
                        <span className={ok ? 'text-foreground' : 'text-muted-foreground'}>{label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ── ASSINATURAS & ORÇAMENTO ──────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          <Card className="lg:col-span-1">
            <CardHeader className="pb-2">
              <CardTitle>Assinaturas recorrentes</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[400px] overflow-auto">
                {isLoading ? (
                  <div className="p-5 pt-2 space-y-4">
                    {[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
                  </div>
                ) : (overview?.saasAnalysis?.length ?? 0) > 0 ? (
                  <div className="divide-y border-t">
                    {overview!.saasAnalysis.map((sub, i) => (
                      <div key={i} className="px-5 py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">{sub.name}</p>
                          <p className="num text-xs text-muted-foreground">Próximo: {formatDate(sub.nextExpectedDate)}</p>
                        </div>
                        <div className="shrink-0 space-y-1 text-right">
                          <p className="num text-sm font-medium text-foreground">{formatCurrency(sub.lastAmount)}</p>
                          {sub.status !== 'active' && (
                            <Badge variant={sub.status === 'increased' ? 'warning' : 'negative'}>
                              {sub.status === 'increased' && <AlertCircle className="h-3 w-3 mr-1" />}
                              {sub.status === 'increased' ? 'Aumentou' : 'Duplicada'}
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-5 pb-8 text-center text-muted-foreground text-sm">
                    Nenhuma assinatura recorrente identificada.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle>Orçado x gasto</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-5 pt-2 space-y-4">
                  {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-8 w-full" />)}
                </div>
              ) : (overview?.budgetAccuracy?.length ?? 0) > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Categoria</TableHead>
                      <TableHead className="text-right">Orçado</TableHead>
                      <TableHead className="text-right">Gasto</TableHead>
                      <TableHead className="text-right">Situação</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {overview!.budgetAccuracy.map((v, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-sm font-medium text-foreground">{v.category}</TableCell>
                        <TableCell className="num text-right text-sm text-muted-foreground">{formatCurrency(v.budgetLimit)}</TableCell>
                        <TableCell className="num text-right text-sm text-foreground">{formatCurrency(v.actualSpent)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-col items-end gap-1">
                            <span className={`num text-xs ${v.isOverBudget ? 'font-medium text-negative' : 'text-muted-foreground'}`}>
                              {v.isOverBudget
                                ? `Excesso ${formatCurrency(Math.abs(v.remaining))}`
                                : `Saldo ${formatCurrency(v.remaining)}`}
                            </span>
                            <Progress value={Math.min(v.variancePercentage, 100)} className={`h-1 w-20 ${v.isOverBudget ? 'bg-negative/20 [&>div]:bg-negative' : ''}`} />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-5 pb-10 pt-4 text-center text-muted-foreground text-sm">
                  Nenhum orçamento definido para este período.
                </div>
              )}
            </CardContent>
          </Card>

        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Gastos por categoria</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-[300px] w-full">
                {isLoading ? (
                  <Skeleton className="h-full w-full" />
                ) : categoryData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={2}
                        stroke="hsl(var(--card))"
                        dataKey="value"
                      >
                        {categoryData.map((_entry, index) => (
                          <Cell key={`cell-${index}`} fill={seriesColor(index)} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: number) => formatCurrency(value)} contentStyle={tooltipStyle} />
                      <Legend verticalAlign="bottom" height={36} formatter={(value: string) => <span className="text-xs text-foreground">{value}</span>} iconType="circle" iconSize={8} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                    Nenhum gasto encontrado neste período
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Top subcategorias</CardTitle>
            </CardHeader>
            <CardContent>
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
                        contentStyle={tooltipStyle}
                      />
                      <Bar dataKey="value" fill={chartTheme.series[0]} radius={[0, 4, 4, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                    Nenhuma subcategoria identificada
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle>Gastos por instituição</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-[250px] w-full">
                {isLoading ? (
                  <Skeleton className="h-full w-full" />
                ) : institutionData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={institutionData} margin={{ top: 20, right: 20, bottom: 20 }}>
                      <CartesianGrid vertical={false} stroke={chartTheme.grid} />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={chartTheme.tick} />
                      <YAxis axisLine={false} tickLine={false} tick={chartTheme.tick} tickFormatter={(v) => hidden ? "" : formatAxisValue(v)} />
                      <Tooltip
                        formatter={(value: number) => formatCurrency(value)}
                        cursor={{ fill: chartTheme.cursor }}
                        contentStyle={tooltipStyle}
                      />
                      <Bar dataKey="value" fill={chartTheme.series[0]} radius={[4, 4, 0, 0]} barSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                    Dados de instituição indisponíveis
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

        </div>
      </div>
    </AppLayout>
  );
}
