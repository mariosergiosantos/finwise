import { AppLayout } from "@/components/AppLayout";
import { OnboardingChecklist } from "@/components/onboarding/OnboardingChecklist";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import { Wallet, Sparkles, Lightbulb, AlertTriangle, ArrowUpRight, ArrowDownRight, Building2, TrendingUp, RefreshCw, Landmark, Target } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { useFormatCurrency, useValuesVisibility } from "@/hooks/useValuesVisibility";
import { Badge } from "@/components/ui/badge";
import { useDashboardData } from "@/hooks/useDashboard";
import { useBudgets, useBudgetSpending } from "@/hooks/useBudgets";
import { useAIInsights, useGenerateAIInsights } from "@/hooks/useAnalytics";
import { useInvestmentsSummary } from "@/hooks/useInvestments";
import { useFinancingsSummary } from "@/hooks/useFinancings";
import { useAccountsSummary } from "@/hooks/useAccounts";
import { CommitmentsCard } from "@/components/open-finance/CommitmentsCard";
import { useGoalsSummary } from "@/hooks/useGoals";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { isUpgradeRequiredError } from "@/lib/plan-gate";

interface Insight {
  id: string;
  type: 'saving' | 'alert' | 'general';
  title: string;
  description: string;
  savingsAmount: number;
}

const WEALTH_LOCKED_TEXT = "Disponível nos planos pagos";

function SummaryCard({ title, value, change, changeType, icon: Icon, loading }: {
  title: string; value: string; change: string; changeType: 'positive' | 'negative' | 'neutral';
  icon: React.ElementType; loading: boolean;
}) {
  if (loading) {
    return (
      <Card>
        <CardContent className="p-6">
          <Skeleton className="h-4 w-24 mb-3" />
          <Skeleton className="h-8 w-32 mb-2" />
          <Skeleton className="h-3 w-20" />
        </CardContent>
      </Card>
    );
  }
  return (
    <Card className="animate-fade-in">
      <CardContent className="p-6">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-medium text-muted-foreground">{title}</span>
          <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
            <Icon className="h-4 w-4 text-primary" />
          </div>
        </div>
        <p className="text-2xl font-heading font-bold text-foreground">{value}</p>
        <div className="flex items-center gap-1 mt-1">
          {changeType === 'positive' ? (
            <ArrowUpRight className="h-3 w-3 text-positive" />
          ) : changeType === 'negative' ? (
            <ArrowDownRight className="h-3 w-3 text-negative" />
          ) : null}
          <span className={`text-xs font-medium ${changeType === 'positive' ? 'text-positive' : changeType === 'negative' ? 'text-negative' : 'text-muted-foreground'}`}>
            {change}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function BudgetProgressItem({ category, limit, spent }: { category: string; limit: number; spent: number }) {
  const formatCurrency = useFormatCurrency();
  const percentage = limit > 0 ? Math.round((spent / limit) * 100) : 0;
  const getColor = () => {
    if (percentage >= 100) return 'bg-negative';
    if (percentage >= 80) return 'bg-warning';
    return 'bg-positive';
  };
  const getTextColor = () => {
    if (percentage >= 100) return 'text-negative';
    if (percentage >= 80) return 'text-warning';
    return 'text-positive';
  };

  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center">
        <span className="text-sm font-medium text-foreground">{category}</span>
        <span className={`text-xs font-semibold ${getTextColor()}`}>{percentage}%</span>
      </div>
      <div className="h-2 rounded-full bg-secondary overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-500 ${getColor()}`} style={{ width: `${Math.min(percentage, 100)}%` }} />
      </div>
      <div className="flex justify-between">
        <span className="text-xs text-muted-foreground">{formatCurrency(spent)}</span>
        <span className="text-xs text-muted-foreground">de {formatCurrency(limit)}</span>
      </div>
    </div>
  );
}

function InsightCard({ insight }: { insight: Insight }) {
  const formatCurrency = useFormatCurrency();
  const getIcon = () => {
    switch (insight.type) {
      case 'saving': return Sparkles;
      case 'alert': return AlertTriangle;
      default: return Lightbulb;
    }
  };
  const getColor = () => {
    switch (insight.type) {
      case 'saving': return 'text-positive bg-positive/10';
      case 'alert': return 'text-warning bg-warning/10';
      default: return 'text-primary bg-primary/10';
    }
  };
  const Icon = getIcon();

  return (
    <div className="flex gap-3 p-3 rounded-lg bg-secondary/50 animate-slide-in-right">
      <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${getColor()}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">{insight.title}</p>
        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{insight.description}</p>
        {insight.savingsAmount > 0 && (
          <Badge variant="secondary" className="mt-2 text-xs text-positive">
            Economia: {formatCurrency(insight.savingsAmount)}/ano
          </Badge>
        )}
      </div>
    </div>
  );
}

interface TooltipEntry { value: number }
const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: TooltipEntry[]; label?: string }) => {
  const formatCurrency = useFormatCurrency();
  if (active && payload && payload.length) {
    return (
      <div className="bg-card border rounded-lg p-3 shadow-lg">
        <p className="text-sm font-semibold text-foreground mb-1">{label}</p>
        <p className="text-xs text-positive">Entradas: {formatCurrency(payload[0]?.value)}</p>
        <p className="text-xs text-negative">Saídas: {formatCurrency(payload[1]?.value)}</p>
      </div>
    );
  }
  return null;
};

export default function Dashboard() {
  const formatCurrency = useFormatCurrency();
  const { hidden } = useValuesVisibility();
  const { data: dashData, isLoading: dashLoading } = useDashboardData();
  const { data: budgetsData, isLoading: budgetsLoading } = useBudgets();
  const { data: spending } = useBudgetSpending();
  const { data: investmentsSummary, isLoading: invLoading, error: invError } = useInvestmentsSummary();
  const { data: financingsSummary, isLoading: finLoading, error: finError } = useFinancingsSummary();
  const { data: accountsSummary, isLoading: accountsLoading } = useAccountsSummary();
  const { data: goalsSummary, isLoading: goalsLoading } = useGoalsSummary();

  const loading = dashLoading || budgetsLoading || invLoading || finLoading || accountsLoading || goalsLoading;

  const balance = dashData?.balance ?? 0;
  const investedAmount = investmentsSummary?.totalCurrentValue ?? 0;
  const debtAmount = financingsSummary?.totalDebt ?? 0;
  // `balance` e o resultado do mes. Com banco conectado existe saldo real, que e o que conta.
  const hasConnectedAccount = accountsSummary?.accounts.some((account) => account.source === "open_finance") ?? false;
  const netWorth = (hasConnectedAccount ? accountsSummary?.totalBalance ?? 0 : balance) + investedAmount - debtAmount;

  // Investimentos e financiamentos são do plano pago (402 no wealth-service). Sem isto os
  // cards mostravam R$ 0,00, como se o usuário não tivesse patrimônio nem dívidas.
  const wealthLocked = isUpgradeRequiredError(invError) || isUpgradeRequiredError(finError);

  const chartData = dashData?.cashFlow ?? [];

  const { data: dbInsights, isLoading: insightsLoading } = useAIInsights();
  const generateInsights = useGenerateAIInsights();

  const currentInsights = dbInsights ?? [];

  const budgetItems = (budgetsData || []).map(b => ({
    category: b.category,
    limit: Number(b.monthlyLimit),
    spent: spending?.[b.category] ?? 0,
  }));

  return (
    <AppLayout title="Dashboard" subtitle="Visão geral das suas finanças">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <OnboardingChecklist />
          <CommitmentsCard />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SummaryCard 
              title="Saldo em Conta" 
              value={formatCurrency(balance)} 
              change="Disponível"
              changeType="neutral" 
              icon={Wallet} 
              loading={loading} 
            />
            {wealthLocked ? (
              <>
                <UpgradeRequiredCard compact title="Investimentos" description={WEALTH_LOCKED_TEXT} />
                <UpgradeRequiredCard compact title="Dívidas Totais" description={WEALTH_LOCKED_TEXT} />
                <UpgradeRequiredCard compact title="Patrimônio Líquido" description={WEALTH_LOCKED_TEXT} />
              </>
            ) : (
              <>
                <SummaryCard
                  title="Investimentos"
                  value={formatCurrency(investedAmount)}
                  change={investmentsSummary?.returnPercentage ? `${investmentsSummary.returnPercentage.toFixed(1)}% rendimento` : "Total alocado"}
                  changeType="positive"
                  icon={TrendingUp}
                  loading={loading}
                />
                <SummaryCard
                  title="Dívidas Totais"
                  value={formatCurrency(debtAmount)}
                  change={financingsSummary?.totalMonthlyPayment ? `${formatCurrency(financingsSummary.totalMonthlyPayment)}/mês` : "Saldo devedor"}
                  changeType="negative"
                  icon={Building2}
                  loading={loading}
                />
                <SummaryCard
                  title="Patrimônio Líquido"
                  value={formatCurrency(netWorth)}
                  change="Saldo + Invest - Dívidas"
                  changeType="positive"
                  icon={Sparkles}
                  loading={loading}
                />
              </>
            )}
            <SummaryCard
              title="Saldo em Contas Bancárias"
              value={formatCurrency(accountsSummary?.totalBalance ?? 0)}
              change={`${accountsSummary?.accounts.length ?? 0} conta(s) cadastrada(s)`}
              changeType="neutral"
              icon={Landmark}
              loading={loading}
            />
            <SummaryCard
              title="Metas Ativas"
              value={formatCurrency(goalsSummary?.totalCurrentAmount ?? 0)}
              change={`${goalsSummary?.completedCount ?? 0} de ${goalsSummary?.totalGoals ?? 0} metas concluídas`}
              changeType="neutral"
              icon={Target}
              loading={loading}
            />
          </div>

          <Card className="animate-fade-in" style={{ animationDelay: '0.1s' }}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-heading">Fluxo de Caixa</CardTitle>
              <p className="text-xs text-muted-foreground">Entradas vs. Saídas dos últimos 6 meses</p>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-[280px] w-full" />
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(160, 84%, 39%)" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="hsl(160, 84%, 39%)" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(217, 71%, 25%)" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="hsl(217, 71%, 25%)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 13%, 91%)" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="hsl(220, 9%, 46%)" />
                    <YAxis tick={{ fontSize: 12 }} stroke="hsl(220, 9%, 46%)" tickFormatter={(v) => hidden ? "" : `${(v / 1000).toFixed(0)}k`} />
                    <Tooltip content={<CustomTooltip />} />
                    <Area type="monotone" dataKey="income" stroke="hsl(160, 84%, 39%)" fillOpacity={1} fill="url(#incomeGrad)" strokeWidth={2} />
                    <Area type="monotone" dataKey="expenses" stroke="hsl(217, 71%, 25%)" fillOpacity={1} fill="url(#expenseGrad)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card className="animate-fade-in" style={{ animationDelay: '0.2s' }}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-heading">Orçamentos por Categoria</CardTitle>
              <p className="text-xs text-muted-foreground">Progresso do mês atual</p>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-6">
                  {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
                </div>
              ) : budgetItems.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">Nenhum orçamento definido. Vá em Orçamentos para criar.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {budgetItems.map(b => (
                    <BudgetProgressItem key={b.category} category={b.category} limit={b.limit} spent={b.spent} />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="animate-fade-in" style={{ animationDelay: '0.3s' }}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base font-heading">Insights de IA</CardTitle>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-muted-foreground hover:text-primary transition-colors"
                  onClick={() => generateInsights.mutate()}
                  disabled={generateInsights.isPending}
                >
                  <RefreshCw className={`h-4 w-4 ${generateInsights.isPending ? 'animate-spin' : ''}`} />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Sugestões inteligentes para suas finanças</p>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {insightsLoading || generateInsights.isPending ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="flex gap-3 p-3 rounded-lg bg-secondary/20">
                      <Skeleton className="h-8 w-8 rounded-lg" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-24" />
                        <Skeleton className="h-3 w-full" />
                      </div>
                    </div>
                  ))
                ) : currentInsights.length === 0 ? (
                  <div className="text-center py-6">
                    <p className="text-sm text-muted-foreground">Nenhum insight gerado ainda.</p>
                    <Button
                      variant="link"
                      className="text-xs mt-1"
                      onClick={() => generateInsights.mutate()}
                    >
                      Gerar agora
                    </Button>
                  </div>
                ) : (
                  currentInsights.map((insight: Insight) => (
                    <InsightCard key={insight.id} insight={insight} />
                  ))
                )}
              </div>
            </CardContent>
          </Card>

        </div>
      </div>
    </AppLayout>
  );
}
