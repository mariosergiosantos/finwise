import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAnalyticsTransactions } from "@/hooks/useTransactions";
import { formatCurrency, formatDate } from "@/lib/mock-data";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from "recharts";
import { useState, useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { PieChart as PieChartIcon, Landmark, Layers, Target, Repeat, ShieldCheck, AlertCircle } from "lucide-react";
import { useFinancialRule, useSaaSHunter, useBudgetVariance } from "@/hooks/useAnalytics";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const COLORS = [
  'hsl(217, 71%, 25%)', // Primary/Dark
  'hsl(160, 84%, 39%)', // Positive
  'hsl(215, 25%, 27%)', // Secondary
  'hsl(25, 95%, 53%)',  // Warning/Orange
  'hsl(350, 80%, 60%)', // Negative/Red
  'hsl(280, 65%, 60%)', // Purple
  'hsl(190, 80%, 45%)', // Blue
  'hsl(45, 90%, 50%)',  // Yellow
];

export default function Analysis() {
  const { data: transactions, isLoading } = useAnalyticsTransactions();
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().getMonth().toString());
  const [selectedYear, setSelectedYear] = useState<string>(new Date().getFullYear().toString());

  // Backend Analytics Hooks
  const { data: ruleData, isLoading: ruleLoading } = useFinancialRule(Number(selectedMonth) + 1, Number(selectedYear));
  const { data: subsData, isLoading: subsLoading } = useSaaSHunter();
  const { data: varianceData, isLoading: varianceLoading } = useBudgetVariance(Number(selectedMonth) + 1, Number(selectedYear));

  const filteredTransactions = useMemo(() => {
    if (!transactions) return [];
    return transactions.filter(tx => {
      // Usa comparação de string para evitar bug de timezone (midnight UTC = dia anterior no Brasil)
      const dateStr = typeof tx.transactionDate === 'string'
        ? tx.transactionDate.split('T')[0]
        : new Date(tx.transactionDate).toISOString().split('T')[0];
      const [txYear, txMonth] = dateStr.split('-');
      return txMonth === String(Number(selectedMonth) + 1).padStart(2, '0') &&
        txYear === selectedYear;
    });
  }, [transactions, selectedMonth, selectedYear]);

  // Data processing for charts
  const categoryData = useMemo(() => {
    const groups: Record<string, number> = {};
    filteredTransactions.forEach(tx => {
      if (tx.type === 'expense') {
        groups[tx.category] = (groups[tx.category] || 0) + Number(tx.amount);
      }
    });
    return Object.entries(groups)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions]);

  const subCategoryData = useMemo(() => {
    const groups: Record<string, number> = {};
    filteredTransactions.forEach(tx => {
      if (tx.type === 'expense' && tx.subCategory) {
        groups[tx.subCategory] = (groups[tx.subCategory] || 0) + Number(tx.amount);
      }
    });
    return Object.entries(groups)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8); // Top 8 subcategories
  }, [filteredTransactions]);

  const institutionData = useMemo(() => {
    const groups: Record<string, number> = {};
    filteredTransactions.forEach(tx => {
      if (tx.type === 'expense') {
        const bank = tx.account || 'Outros';
        groups[bank] = (groups[bank] || 0) + Number(tx.amount);
      }
    });
    return Object.entries(groups)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions]);

  const totalExpenses = categoryData.reduce((sum, item) => sum + item.value, 0);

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
                  {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'].map((m, i) => (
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
              <p className="text-2xl font-heading font-bold text-negative">{formatCurrency(totalExpenses)}</p>
            </div>
          </CardContent>
        </Card>

        {/* ── RULE 50-30-20 SECTION ───────────────────────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="md:col-span-2 border-primary/20 shadow-sm animate-fade-in">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" /> Saúde Financeira (Regra 50-30-20)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {ruleLoading ? (
                <div className="h-24 bg-secondary/20 animate-pulse rounded-lg" />
              ) : ruleData && ruleData.totalIncome > 0 ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Essencial (50%)</p>
                      <p className="text-2xl font-bold text-primary">{ruleData.essentialPercent}%</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Lifestyle (30%)</p>
                      <p className="text-2xl font-bold text-warning">{ruleData.lifestylePercent}%</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">Financeiro (20%)</p>
                      <p className="text-2xl font-bold text-positive">{ruleData.savingsPercent}%</p>
                    </div>
                  </div>
                  <div className="flex h-3 w-full rounded-full overflow-hidden bg-secondary">
                    <div className="bg-primary transition-all duration-500" style={{ width: `${ruleData.essentialPercent}%` }} />
                    <div className="bg-warning transition-all duration-500" style={{ width: `${ruleData.lifestylePercent}%` }} />
                    <div className="bg-positive transition-all duration-500" style={{ width: `${ruleData.savingsPercent}%` }} />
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
            <CardContent className="flex items-center justify-center h-[100px]">
              <div className="text-center">
                {!ruleData || ruleData.totalIncome === 0 ? (
                  <p className="text-sm font-medium text-muted-foreground">Registre receitas para avaliar sua saúde financeira.</p>
                ) : ruleData.savingsPercent >= 20 ? (
                  <p className="text-sm font-medium text-positive">✅ Você atingiu sua meta de economia!</p>
                ) : (
                  <p className="text-sm font-medium text-muted-foreground">💡 Tente reduzir gastos variáveis para economizar mais.</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ── SAAS HUNTER & BUDGET VARIANCE ────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* SaaS Hunter: Recurrent Subscriptions */}
          <Card className="lg:col-span-1 shadow-sm border-primary/20">
            <CardHeader className="pb-2 border-b">
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <Repeat className="h-4 w-4 text-primary" /> SaaS Hunter (Assinaturas)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[400px] overflow-auto">
                {subsLoading ? (
                  <div className="p-4 space-y-4">
                    {[1, 2, 3].map(i => <div key={i} className="h-10 bg-secondary/20 animate-pulse rounded" />)}
                  </div>
                ) : subsData?.length > 0 ? (
                  <div className="divide-y">
                    {subsData.map((sub: any, i: number) => (
                      <div key={i} className="p-4 hover:bg-muted/50 transition-colors flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-sm">{sub.name}</p>
                          <p className="text-xs text-muted-foreground">Próximo: {formatDate(sub.nextExpectedDate)}</p>
                        </div>
                        <div className="text-right space-y-1">
                          <p className="text-sm font-bold">{formatCurrency(sub.lastAmount)}</p>
                          <Badge
                            variant={sub.status === 'increased' ? 'destructive' : sub.status === 'duplicate' ? 'destructive' : 'secondary'}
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

          {/* Budget vs Actual: Variance Analysis */}
          <Card className="lg:col-span-2 shadow-sm border-primary/20">
            <CardHeader className="pb-2 border-b">
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <Layers className="h-4 w-4 text-primary" /> Acurácia do Orçamento (Variance)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {varianceLoading ? (
                <div className="p-8 space-y-4">
                  {[1, 2, 3, 4].map(i => <div key={i} className="h-8 bg-secondary/20 animate-pulse rounded" />)}
                </div>
              ) : varianceData?.length > 0 ? (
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
                    {varianceData.map((v: any, i: number) => (
                      <TableRow key={i}>
                        <TableCell className="font-medium text-sm">{v.category}</TableCell>
                        <TableCell className="text-right text-xs">{formatCurrency(v.budgetLimit)}</TableCell>
                        <TableCell className="text-right text-xs font-semibold">{formatCurrency(v.actualSpent)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-col items-end gap-1">
                            <span className={`text-[10px] font-bold ${v.isOverBudget ? 'text-negative' : 'text-positive'}`}>
                              {v.isOverBudget ? `Excesso ${formatCurrency(Math.abs(v.remaining))}` : `Saldo ${formatCurrency(v.remaining)}`}
                            </span>
                            <Progress value={Math.min(v.variancePercentage, 100)} className={`h-1 w-20 ${v.isOverBudget ? 'bg-negative/20 text-negative' : ''}`} />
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
