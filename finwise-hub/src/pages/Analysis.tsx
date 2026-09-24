import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from "recharts";
import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PieChart as PieChartIcon, Landmark, Layers, Target, Repeat, ShieldCheck, AlertCircle, CheckCircle2, XCircle, Lock } from "lucide-react";
import { useAnalyticsOverview } from "@/hooks/useAnalytics";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const COLORS = [
  'hsl(217, 71%, 25%)',
  'hsl(160, 84%, 39%)',
  'hsl(215, 25%, 27%)',
  'hsl(25, 95%, 53%)',
  'hsl(350, 80%, 60%)',
  'hsl(280, 65%, 60%)',
  'hsl(190, 80%, 45%)',
  'hsl(45, 90%, 50%)',
];

const HEALTH_STATUS_CONFIG = {
  excellent: { label: 'Excelente', className: 'text-positive' },
  good:      { label: 'Boa',       className: 'text-primary'  },
  warning:   { label: 'Atenção',   className: 'text-warning'  },
  critical:  { label: 'Crítica',   className: 'text-negative' },
};

export default function Analysis() {
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().getMonth().toString());
  const [selectedYear, setSelectedYear] = useState<string>(new Date().getFullYear().toString());

  const month = Number(selectedMonth) + 1;
  const year = Number(selectedYear);

  const { data: overview, isLoading, error } = useAnalyticsOverview(month, year);

  // A tela inteira e uma feature paga (Analises Avancadas). Sem tratar o erro, `overview`
  // ficava undefined no 402 e todo card renderizava o mesmo "vazio" de quem nao tem gasto
  // ou receita nenhuma — enganoso pra quem tem transacoes reais no periodo. Mostra um
  // convite pra upgrade em vez de fingir que nao ha dados.
  const requiresUpgrade = error instanceof ApiError && error.status === 402;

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
        <Card className="border-primary/20">
          <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
              <Lock className="h-6 w-6 text-primary" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-heading font-bold">Análise disponível nos planos pagos</h2>
              <p className="max-w-md text-sm text-muted-foreground">
                Esta funcionalidade requer um plano superior. Faça upgrade para desbloquear a
                Regra 50-30-20, SaaS Hunter, acurácia de orçamento e os gráficos de gastos.
              </p>
            </div>
            <Button asChild>
              <Link to="/settings?tab=plan">Ver planos e fazer upgrade</Link>
            </Button>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Análise Financeira" subtitle="Insights detalhados dos seus gastos e instituições">
      <div className="space-y-6">

        {/* Filters */}
        <Card className="border-primary/20 bg-primary/3">
          <CardContent className="p-4 flex flex-col sm:flex-row items-end gap-4">
            <div className="space-y-1.5 flex-1 max-w-[200px]">
              <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Mês</Label>
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue placeholder="Mês" />
                </SelectTrigger>
                <SelectContent>
                  {['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'].map((m, i) => (
                    <SelectItem key={i} value={i.toString()}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 flex-1 max-w-[120px]">
              <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Ano</Label>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue placeholder="Ano" />
                </SelectTrigger>
                <SelectContent>
                  {[2024, 2025, 2026].map(y => (
                    <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="ml-auto text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-0.5">Total de Gastos no Período</p>
              <p className="text-2xl font-heading font-bold text-negative">
                {isLoading ? '—' : formatCurrency(overview?.totalSpent ?? 0)}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* ── RULE 50-30-20 + HEALTH GOAL ─────────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="md:col-span-2 border-primary/20 shadow-sm animate-fade-in">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" /> Saúde Financeira (Regra 50-30-20)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="h-24 bg-secondary/20 animate-pulse rounded-lg" />
              ) : hasIncome && rule ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Essencial (50%)</p>
                      <p className="text-2xl font-bold text-primary">{rule.essentialPercent}%</p>
                      <p className="text-xs text-muted-foreground">{formatCurrency(rule.essential)}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Lifestyle (30%)</p>
                      <p className="text-2xl font-bold text-warning">{rule.lifestylePercent}%</p>
                      <p className="text-xs text-muted-foreground">{formatCurrency(rule.lifestyle)}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Financeiro (20%)</p>
                      <p className="text-2xl font-bold text-positive">{rule.savingsPercent}%</p>
                      <p className="text-xs text-muted-foreground">{formatCurrency(rule.savings)}</p>
                    </div>
                  </div>
                  <div className="flex h-3 w-full rounded-full overflow-hidden bg-secondary">
                    <div className="bg-primary transition-all duration-500" style={{ width: `${Math.min(rule.essentialPercent, 100)}%` }} />
                    <div className="bg-warning transition-all duration-500" style={{ width: `${Math.min(rule.lifestylePercent, 100 - rule.essentialPercent)}%` }} />
                    <div className="bg-positive transition-all duration-500" style={{ width: `${Math.min(rule.savingsPercent, Math.max(0, 100 - rule.essentialPercent - rule.lifestylePercent))}%` }} />
                  </div>
                </div>
              ) : (
                <div className="h-24 flex items-center justify-center text-sm text-muted-foreground">
                  Nenhuma receita registrada para este período — a regra 50-30-20 requer receitas para calcular os percentuais.
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-primary/20 shadow-sm animate-fade-in" style={{ animationDelay: '0.1s' }}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" /> Meta de Saúde
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="h-24 bg-secondary/20 animate-pulse rounded-lg" />
              ) : !hasIncome || !health ? (
                <div className="flex items-center justify-center h-24">
                  <p className="text-sm font-medium text-muted-foreground text-center">
                    Registre receitas para avaliar sua saúde financeira.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-end justify-between">
                    <div>
                      <p className={`text-4xl font-bold ${HEALTH_STATUS_CONFIG[health.status].className}`}>
                        {health.score}
                      </p>
                      <p className="text-xs text-muted-foreground">/ 100</p>
                    </div>
                    <Badge variant="outline" className={`${HEALTH_STATUS_CONFIG[health.status].className} border-current`}>
                      {HEALTH_STATUS_CONFIG[health.status].label}
                    </Badge>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {[
                      { ok: health.details.essentialOk, label: 'Essencial ≤ 50%' },
                      { ok: health.details.lifestyleOk, label: 'Lifestyle ≤ 30%' },
                      { ok: health.details.savingsOk,   label: 'Economia ≥ 20%'  },
                    ].map(({ ok, label }) => (
                      <div key={label} className="flex items-center gap-1.5">
                        {ok
                          ? <CheckCircle2 className="h-3.5 w-3.5 text-positive shrink-0" />
                          : <XCircle className="h-3.5 w-3.5 text-negative shrink-0" />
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

        {/* ── SAAS HUNTER & BUDGET VARIANCE ────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          <Card className="lg:col-span-1 shadow-sm border-primary/20">
            <CardHeader className="pb-2 border-b">
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <Repeat className="h-4 w-4 text-primary" /> SaaS Hunter (Assinaturas)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[400px] overflow-auto">
                {isLoading ? (
                  <div className="p-4 space-y-4">
                    {[1, 2, 3].map(i => <div key={i} className="h-10 bg-secondary/20 animate-pulse rounded" />)}
                  </div>
                ) : (overview?.saasAnalysis?.length ?? 0) > 0 ? (
                  <div className="divide-y">
                    {overview!.saasAnalysis.map((sub, i) => (
                      <div key={i} className="p-4 hover:bg-muted/50 transition-colors flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-sm">{sub.name}</p>
                          <p className="text-xs text-muted-foreground">Próximo: {formatDate(sub.nextExpectedDate)}</p>
                        </div>
                        <div className="text-right space-y-1">
                          <p className="text-sm font-bold">{formatCurrency(sub.lastAmount)}</p>
                          <Badge
                            variant={sub.status !== 'active' ? 'destructive' : 'secondary'}
                            className="text-[10px] h-5"
                          >
                            {sub.status === 'increased' && <AlertCircle className="h-3 w-3 mr-1" />}
                            {sub.status === 'active' ? 'Ativa' : sub.status === 'increased' ? 'Aumentou' : 'Duplicada'}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 text-center text-muted-foreground text-sm">
                    Nenhuma assinatura recorrente identificada.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 shadow-sm border-primary/20">
            <CardHeader className="pb-2 border-b">
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <Layers className="h-4 w-4 text-primary" /> Acurácia do Orçamento (Variance)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-8 space-y-4">
                  {[1, 2, 3, 4].map(i => <div key={i} className="h-8 bg-secondary/20 animate-pulse rounded" />)}
                </div>
              ) : (overview?.budgetAccuracy?.length ?? 0) > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow className="bg-secondary/10">
                      <TableHead className="text-[10px] font-bold uppercase">Categoria</TableHead>
                      <TableHead className="text-[10px] font-bold uppercase text-right">Orçado</TableHead>
                      <TableHead className="text-[10px] font-bold uppercase text-right">Gasto</TableHead>
                      <TableHead className="text-[10px] font-bold uppercase text-right">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {overview!.budgetAccuracy.map((v, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-medium text-sm">{v.category}</TableCell>
                        <TableCell className="text-right text-xs">{formatCurrency(v.budgetLimit)}</TableCell>
                        <TableCell className="text-right text-xs font-semibold">{formatCurrency(v.actualSpent)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-col items-end gap-1">
                            <span className={`text-[10px] font-bold ${v.isOverBudget ? 'text-negative' : 'text-positive'}`}>
                              {v.isOverBudget
                                ? `Excesso ${formatCurrency(Math.abs(v.remaining))}`
                                : `Saldo ${formatCurrency(v.remaining)}`}
                            </span>
                            <Progress value={Math.min(v.variancePercentage, 100)} className={`h-1 w-20 ${v.isOverBudget ? 'bg-negative/20' : ''}`} />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="p-12 text-center text-muted-foreground text-sm">
                  Nenhum orçamento definido para este período.
                </div>
              )}
            </CardContent>
          </Card>

        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Categories Chart */}
          <Card className="animate-fade-in shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base font-heading flex items-center gap-2">
                  <PieChartIcon className="h-4 w-4 text-primary" /> Gastos por Categoria
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="h-[300px] w-full">
                {isLoading ? (
                  <div className="h-full w-full bg-secondary/20 animate-pulse rounded-lg" />
                ) : categoryData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {categoryData.map((_entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number) => formatCurrency(value)}
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      />
                      <Legend verticalAlign="bottom" height={36} />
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

          {/* Subcategories Chart */}
          <Card className="animate-fade-in shadow-sm transition-all" style={{ animationDelay: '0.1s' }}>
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base font-heading flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" /> Top Subcategorias
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="h-[300px] w-full">
                {isLoading ? (
                  <div className="h-full w-full bg-secondary/20 animate-pulse rounded-lg" />
                ) : subCategoryData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={subCategoryData} margin={{ left: 40, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="hsl(var(--muted)/0.3)" />
                      <XAxis type="number" hide />
                      <YAxis
                        dataKey="name"
                        type="category"
                        tick={{ fontSize: 11 }}
                        width={100}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(value: number) => formatCurrency(value)}
                        cursor={{ fill: 'hsl(var(--primary)/0.05)' }}
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      />
                      <Bar dataKey="value" fill="hsl(217, 71%, 25%)" radius={[0, 4, 4, 0]} barSize={20} />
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

          {/* Institutions Chart */}
          <Card className="animate-fade-in shadow-sm lg:col-span-2" style={{ animationDelay: '0.2s' }}>
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base font-heading flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-primary" /> Gastos por Instituição
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="h-[250px] w-full">
                {isLoading ? (
                  <div className="h-full w-full bg-secondary/20 animate-pulse rounded-lg" />
                ) : institutionData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={institutionData} margin={{ top: 20, right: 20, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--muted)/0.3)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12 }} tickFormatter={(v) => `${(v / 1000).toFixed(1)}k`} />
                      <Tooltip
                        formatter={(value: number) => formatCurrency(value)}
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      />
                      <Bar dataKey="value" fill="hsl(160, 84%, 39%)" radius={[4, 4, 0, 0]} barSize={40} />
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
