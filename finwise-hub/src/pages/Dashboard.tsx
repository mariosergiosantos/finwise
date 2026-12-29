import { Link } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { OnboardingChecklist } from "@/components/onboarding/OnboardingChecklist";
import { Stat, StatRow } from "@/components/data/Stat";
import { EmptyState } from "@/components/data/EmptyState";
import { LegendDot } from "@/components/data/LegendDot";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Building2, CheckCircle2, CreditCard, Landmark, Lock, RefreshCw, Target, TrendingUp } from "lucide-react";
import { allBudgetsWithinLimit } from "@/lib/budget-status";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { useFormatCurrency, useMaskCurrencyText, useValuesVisibility } from "@/hooks/useValuesVisibility";
import { useDashboardData } from "@/hooks/useDashboard";
import { useBudgets, useBudgetSpending } from "@/hooks/useBudgets";
import { useAIInsights, useGenerateAIInsights } from "@/hooks/useAnalytics";
import { useInvestmentsSummary } from "@/hooks/useInvestments";
import { useFinancingsSummary } from "@/hooks/useFinancings";
import { useAccountsSummary } from "@/hooks/useAccounts";
import { ForecastCard } from "@/components/dashboard/ForecastCard";
import { NetWorthChart } from "@/components/dashboard/NetWorthChart";
import { CommitmentsCard } from "@/components/open-finance/CommitmentsCard";
import { TrialOrPlansLink } from "@/components/StartTrialButton";
import { useGoalsSummary } from "@/hooks/useGoals";
import { hasPlanFeature, isUpgradeRequiredError } from "@/lib/plan-gate";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { AiConsentNotice } from "@/components/AiConsentNotice";
import { chartTheme, formatAxisValue } from "@/lib/chart-theme";
import { cn, formatDate } from "@/lib/utils";
import { useTransactions } from "@/hooks/useTransactions";
import { MonthNavigator } from "@/components/data/MonthNavigator";
import { usePeriod } from "@/hooks/usePeriod";
import { transactionsPath } from "@/lib/transaction-filters";
import { compareWithPrevious, currentPeriod, isSamePeriod, periodLabel, previousPeriod } from "@/lib/period";
import { insightSavings, insightTargetLink, sortInsights, type Insight, type InsightType } from "@/lib/insights";


const WEALTH_LOCKED_TEXT = "Disponível nos planos pagos";
// Orçamentos exibidos no painel: os mais próximos do limite. O restante fica em /budgets.
const BUDGETS_ON_DASHBOARD = 4;

const INSIGHT_LABEL: Record<InsightType, { text: string; variant: "positive" | "warning" | "neutral" }> = {
  saving: { text: "Economia", variant: "positive" },
  alert: { text: "Atenção", variant: "warning" },
  tip: { text: "Dica", variant: "neutral" },
  achievement: { text: "Conquista", variant: "positive" },
};

const INCOME_COLOR = chartTheme.series[0];
const EXPENSES_COLOR = chartTheme.series[1];

function BudgetProgressItem({ category, limit, spent, to }: { category: string; limit: number; spent: number; to?: string }) {
  const formatCurrency = useFormatCurrency();
  const percentage = limit > 0 ? Math.round((spent / limit) * 100) : 0;
  // A cor do preenchimento é o estado do orçamento: só muda quando pede atenção.
  const fill = percentage >= 100 ? "bg-negative" : percentage >= 80 ? "bg-warning" : "bg-primary";
  const percentageTone = percentage >= 100 ? "text-negative" : percentage >= 80 ? "text-warning" : "text-muted-foreground";

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-sm font-medium text-foreground">
          {to ? <Link to={to} className="hover:underline">{category}</Link> : category}
        </span>
        <span className="num shrink-0 text-sm text-muted-foreground">
          {formatCurrency(spent)} <span className="text-muted-foreground/70">de {formatCurrency(limit)}</span>
        </span>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full transition-[width] duration-300 ease-out", fill)} style={{ width: `${Math.min(percentage, 100)}%` }} />
        </div>
        <span className={cn("num w-10 shrink-0 text-right text-xs font-medium", percentageTone)}>{percentage}%</span>
      </div>
    </div>
  );
}

function InsightItem({ insight }: { insight: Insight }) {
  const formatCurrency = useFormatCurrency();
  const maskText = useMaskCurrencyText();
  // Tipo fora do contrato (linhas antigas gravadas como "general") cai em "Dica".
  const label = Object.prototype.hasOwnProperty.call(INSIGHT_LABEL, insight.type) ? INSIGHT_LABEL[insight.type] : INSIGHT_LABEL.tip;
  const savings = insightSavings(insight.savingsAmount);
  const link = insightTargetLink(insight.target);

  return (
    <li className="min-w-0 py-4 first:pt-0 last:pb-0">
      <Badge variant={label.variant}>{label.text}</Badge>
      <p className="mt-2 break-words text-sm font-medium text-foreground">{maskText(insight.title)}</p>
      <p className="mt-1 break-words text-sm leading-relaxed text-muted-foreground">{maskText(insight.description)}</p>
      {insight.action && (
        <p className="mt-3 break-words rounded-md bg-muted px-3 py-2 text-sm leading-relaxed text-foreground">
          <span className="font-medium">O que fazer:</span> {maskText(insight.action)}
        </p>
      )}
      {(savings > 0 || link) && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {savings > 0 && (
            <p className="text-xs font-medium text-positive">
              Economia: {formatCurrency(savings)}/ano
            </p>
          )}
          {link && (
            <Link to={link.to} className="text-xs font-medium text-primary hover:underline">
              {link.label}
            </Link>
          )}
        </div>
      )}
    </li>
  );
}

interface TooltipEntry { value: number }
const CashFlowTooltip = ({ active, payload, label }: { active?: boolean; payload?: TooltipEntry[]; label?: string }) => {
  const formatCurrency = useFormatCurrency();
  if (active && payload && payload.length) {
    return (
      <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-sm">
        <p className="mb-1.5 font-medium text-foreground">{label}</p>
        <p className="num flex items-center justify-between gap-6 text-muted-foreground">
          <LegendDot color={INCOME_COLOR} label="Entradas" />
          <span className="font-medium text-foreground">{formatCurrency(payload[0]?.value)}</span>
        </p>
        <p className="num mt-1 flex items-center justify-between gap-6 text-muted-foreground">
          <LegendDot color={EXPENSES_COLOR} label="Saídas" />
          <span className="font-medium text-foreground">{formatCurrency(payload[1]?.value)}</span>
        </p>
      </div>
    );
  }
  return null;
};

export default function Dashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const formatCurrency = useFormatCurrency();
  const { hidden } = useValuesVisibility();
  // O mês do painel: totais, fluxo de caixa e orçamentos seguem a escolha. Saldos, investimentos e
  // dívidas são a situação de hoje e não mudam com o mês.
  const { period, setPeriod } = usePeriod();
  const viewingCurrentMonth = isSamePeriod(period, currentPeriod());
  const previous = previousPeriod(period);
  const { data: dashData, isLoading: dashLoading, isError: dashError, refetch: refetchDash } = useDashboardData(period);
  const { data: budgetsData, isLoading: budgetsLoading, isError: budgetsError, refetch: refetchBudgets } = useBudgets(period.month, period.year);
  const { data: spendingData, isError: spendingError, refetch: refetchSpending } = useBudgetSpending(period.month, period.year);
  const budgetsLoadFailed = budgetsError || spendingError;
  const retryBudgets = () => {
    if (budgetsError) refetchBudgets();
    if (spendingError) refetchSpending();
  };
  const spending = spendingData as Record<string, number> | undefined;
  const { data: investmentsSummary, isLoading: invLoading, error: invError } = useInvestmentsSummary();
  const { data: financingsData, isLoading: finLoading, error: finError } = useFinancingsSummary();
  const financingsSummary = financingsData as { totalDebt?: number; totalMonthlyPayment?: number } | undefined;
  // As 5 mais recentes do mês em exibição: o painel mostrava totais, mas nenhum lançamento.
  const { data: latestResponse, isLoading: latestLoading, isError: latestError, refetch: refetchLatest } =
    useTransactions(String(period.month), String(period.year), 1, 5);
  const latestTransactions = latestResponse?.data ?? [];
  const { data: accountsSummary, isLoading: accountsLoading, isError: accountsError, refetch: refetchAccounts } = useAccountsSummary();
  const { data: goalsSummary, isLoading: goalsLoading, isError: goalsError, refetch: refetchGoals } = useGoalsSummary();
  // Sem estes dados o painel mostraria R$ 0,00 em tudo, como se a pessoa não tivesse nada.
  const summaryFailed = dashError || accountsError || goalsError;
  const retrySummary = () => {
    if (dashError) refetchDash();
    if (accountsError) refetchAccounts();
    if (goalsError) refetchGoals();
  };

  const loading = dashLoading || budgetsLoading || invLoading || finLoading || accountsLoading || goalsLoading;

  const balance = dashData?.balance ?? 0;
  const monthIncome = dashData?.income ?? 0;
  const monthExpenses = dashData?.expenses ?? 0;
  const investedAmount = investmentsSummary?.totalCurrentValue ?? 0;
  const debtAmount = financingsSummary?.totalDebt ?? 0;
  // `balance` e o resultado do mes. Com banco conectado existe saldo real, que e o que conta.
  // Saldo em conta = soma dos saldos das contas (saldo inicial + transações confirmadas, ou o
  // saldo do banco nas conectadas). O resultado do mês (`balance`) NÃO é saldo: usá-lo aqui fazia
  // o patrimônio "cair" em todo mês de gasto alto, mesmo sem perda real.
  const cashOnHand = accountsSummary?.totalBalance ?? 0;
  // Cartão de crédito não é saldo: o total em aberto nele entra como dívida.
  const creditCardDebt = accountsSummary?.creditCardDebt ?? 0;
  const hasCreditCards = (accountsSummary?.creditCards?.length ?? 0) > 0;
  // Faturas em aberto são estimativas (o Open Finance só informa a fatura quando ela fecha).
  const openBillsTotal =
    (accountsSummary?.creditCards ?? []).reduce((sum, card) => sum + Math.round((card.openBill?.estimatedAmount ?? 0) * 100), 0) / 100;
  const accountsCount = accountsSummary?.accounts.filter((account) => account.type !== "credit_card").length ?? 0;
  const hasAccounts = accountsCount > 0;
  const netWorth = cashOnHand + investedAmount - debtAmount - creditCardDebt;
  const cashHint = hasAccounts ? (
    `${accountsCount} conta(s) cadastrada(s)`
  ) : (
    <>
      Nenhuma conta cadastrada.{" "}
      <Link to="/accounts" className="font-medium text-primary hover:underline">Cadastrar</Link>
    </>
  );

  // Investimentos e financiamentos são do plano pago (402 no core-finance-service). Sem isto o
  // painel mostraria R$ 0,00, como se o usuário não tivesse patrimônio nem dívidas.
  const wealthLocked = isUpgradeRequiredError(invError) || isUpgradeRequiredError(finError);

  const chartData = dashData?.cashFlow ?? [];

  const { data: dbInsights, isLoading: insightsLoading, isError: insightsError, refetch: refetchInsights } = useAIInsights();
  const generateInsights = useGenerateAIInsights();

  // O ai-service já ordena, mas a tela não depende disso: prioridade primeiro, sem prioridade no fim.
  const currentInsights = sortInsights((dbInsights ?? []) as Insight[]);
  // Insights de IA são pagos (402 no ai-service). Sem este aviso o botão "Gerar agora"
  // falhava em silêncio no plano gratuito.
  const insightsLocked = !hasPlanFeature(user, "ai_categorization");
  const handleGenerateInsights = () =>
    generateInsights.mutate(undefined, {
      onError: (error) =>
        toast({
          title: "Não foi possível gerar os insights",
          description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
          variant: "destructive",
        }),
    });

  const compare = (current: number, before: number | undefined) =>
    dashData?.previous && before !== undefined ? compareWithPrevious(current, before, previous.month) : undefined;

  const budgetItems = (budgetsData || [])
    .map(b => {
      const limit = Number(b.monthlyLimit);
      const spent = spending?.[b.category] ?? 0;
      return { category: b.category, categoryId: b.categoryId, limit, spent, usage: limit > 0 ? spent / limit : 0 };
    })
    // O que está mais perto de estourar vem primeiro: é o que pede decisão.
    .sort((a, b) => b.usage - a.usage);
  const visibleBudgets = budgetItems.slice(0, BUDGETS_ON_DASHBOARD);
  const budgetsHealthy = allBudgetsWithinLimit(budgetItems);

  const goalsStat = (
    <Stat
      label="Metas"
      icon={Target}
      value={formatCurrency(goalsSummary?.totalCurrentAmount ?? 0)}
      hint={`${goalsSummary?.completedCount ?? 0} de ${goalsSummary?.totalGoals ?? 0} metas concluídas`}
      loading={loading}
    />
  );

  // Mesmas duas informações da tela de Contas: a dívida inteira no cartão e as faturas em aberto.
  const cardsStat = hasCreditCards ? (
    <Stat
      label="Cartões de crédito"
      icon={CreditCard}
      value={formatCurrency(creditCardDebt)}
      tone="negative"
      hint={`Faturas em aberto ${formatCurrency(openBillsTotal)}`}
      loading={loading}
    />
  ) : null;

  return (
    <AppLayout title="Visão geral" subtitle="Suas finanças em um só lugar">
      <div className="space-y-8">
        <OnboardingChecklist />

        {summaryFailed && (
          <QueryErrorState
            ariaLabel="Resumo financeiro"
            title="Não foi possível carregar o resumo"
            description="Os valores abaixo podem estar incompletos. Tente de novo."
            className="rounded-lg border py-5"
            onRetry={retrySummary}
          />
        )}

        <p className="text-xs text-muted-foreground">Compras no cartão contam no mês da fatura, não no da compra.</p>
        <section aria-label="Resumo financeiro" className="space-y-6">
          {wealthLocked ? (
            <>
              <Stat
                size="hero"
                label="Saldo em Conta"
                value={formatCurrency(cashOnHand)}
                tone={cashOnHand < 0 ? "negative" : "default"}
                hint={cashHint}
                loading={loading}
              />
              <StatRow className="border-t pt-5">
                {goalsStat}
                {cardsStat}
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Lock className="h-3 w-3" aria-hidden /> Investimentos, dívidas e patrimônio
                  </p>
                  <p className="mt-1 text-sm font-medium text-foreground">{WEALTH_LOCKED_TEXT}</p>
                  <TrialOrPlansLink className="mt-0.5" />
                </div>
              </StatRow>
            </>
          ) : (
            <>
              <Stat
                size="hero"
                label="Patrimônio líquido"
                value={formatCurrency(netWorth)}
                hint={hasCreditCards ? "Saldo + Invest - Dívidas - Cartões" : "Saldo + Invest - Dívidas"}
                tone={netWorth > 0 ? "positive" : netWorth < 0 ? "negative" : "default"}
                loading={loading}
              />
              <StatRow className="border-t pt-5">
                <Stat
                  label="Em conta"
                  icon={Landmark}
                  value={formatCurrency(cashOnHand)}
                  tone={cashOnHand < 0 ? "negative" : "default"}
                  hint={cashHint}
                  loading={loading}
                />
                <Stat
                  label="Investimentos"
                  icon={TrendingUp}
                  value={formatCurrency(investedAmount)}
                  tone="positive"
                  hint={investmentsSummary?.returnPercentage ? `${investmentsSummary.returnPercentage.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% de rendimento` : "Total alocado"}
                  loading={loading}
                />
                <Stat
                  label="Dívidas"
                  icon={Building2}
                  value={formatCurrency(debtAmount)}
                  tone="negative"
                  hint={financingsSummary?.totalMonthlyPayment ? `${formatCurrency(financingsSummary.totalMonthlyPayment)}/mês` : "Saldo devedor"}
                  loading={loading}
                />
                {cardsStat}
                {goalsStat}
              </StatRow>
            </>
          )}
        </section>

        {!wealthLocked && <NetWorthChart />}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <MonthNavigator period={period} onChange={setPeriod} />
          {!viewingCurrentMonth && (
            <p className="text-xs text-muted-foreground">
              Entradas, saídas e orçamentos de {periodLabel(period)}. Saldos, investimentos e dívidas mostram a situação de hoje.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
                <div>
                  <CardTitle>Fluxo de caixa</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Entradas e saídas dos 6 meses até {periodLabel(period).toLowerCase()}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-4 pt-1">
                  <LegendDot color={INCOME_COLOR} label="Entradas" />
                  <LegendDot color={EXPENSES_COLOR} label="Saídas" />
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <StatRow>
                  <Stat
                    label="Resultado do mês"
                    value={formatCurrency(balance)}
                    tone={balance > 0 ? "positive" : balance < 0 ? "negative" : "default"}
                    hint={compare(balance, dashData?.previous?.balance)}
                    loading={loading}
                  />
                  <Stat
                    label="Entradas"
                    value={formatCurrency(monthIncome)}
                    tone="positive"
                    hint={compare(monthIncome, dashData?.previous?.income)}
                    loading={loading}
                  />
                  <Stat
                    label="Saídas"
                    value={formatCurrency(monthExpenses)}
                    tone="negative"
                    hint={compare(monthExpenses, dashData?.previous?.expenses)}
                    loading={loading}
                  />
                </StatRow>
                {loading ? (
                  <Skeleton className="h-[240px] w-full" />
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={chartData} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barGap={2} barCategoryGap="28%">
                      <CartesianGrid vertical={false} stroke={chartTheme.grid} />
                      <XAxis dataKey="month" tick={chartTheme.tick} tickLine={false} axisLine={false} tickMargin={8} />
                      <YAxis
                        tick={chartTheme.tick}
                        tickLine={false}
                        axisLine={false}
                        width={40}
                        tickFormatter={(v) => hidden ? "" : formatAxisValue(v)}
                      />
                      <Tooltip content={<CashFlowTooltip />} cursor={{ fill: chartTheme.cursor }} />
                      <Bar dataKey="income" name="Entradas" fill={INCOME_COLOR} radius={[4, 4, 0, 0]} maxBarSize={18} />
                      <Bar dataKey="expenses" name="Saídas" fill={EXPENSES_COLOR} radius={[4, 4, 0, 0]} maxBarSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
                <div>
                  <CardTitle>Orçamentos</CardTitle>
                  {budgetsHealthy && !budgetsLoadFailed ? (
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-positive">
                      <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0" /> Todos os orçamentos dentro do limite
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Mais próximos do limite {viewingCurrentMonth ? "neste mês" : `em ${periodLabel(period).toLowerCase()}`}
                    </p>
                  )}
                </div>
                {budgetItems.length > 0 && (
                  <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0 text-muted-foreground">
                    <Link to="/budgets">
                      {budgetItems.length > BUDGETS_ON_DASHBOARD ? `Ver todos (${budgetItems.length})` : "Ver orçamentos"}
                    </Link>
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="space-y-5">
                    {[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
                  </div>
                ) : budgetsLoadFailed ? (
                  <QueryErrorState
                    title="Não foi possível carregar os orçamentos"
                    description=""
                    className="py-6"
                    onRetry={retryBudgets}
                  />
                ) : budgetItems.length === 0 ? (
                  <EmptyState
                    title="Nenhum orçamento definido"
                    description="Defina limites por categoria para acompanhar seus gastos do mês."
                    action={<Button asChild variant="outline" size="sm"><Link to="/budgets">Criar orçamento</Link></Button>}
                  />
                ) : (
                  <div className="space-y-5">
                    {visibleBudgets.map(b => (
                      <BudgetProgressItem key={b.category} category={b.category} limit={b.limit} spent={b.spent} to={b.categoryId ? transactionsPath({ category: b.categoryId, type: 'expense' }, period) : undefined} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card role="region" aria-label="Últimas transações">
              <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
                <div>
                  <CardTitle>Últimas transações</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Os lançamentos mais recentes {viewingCurrentMonth ? "deste mês" : `de ${periodLabel(period).toLowerCase()}`}
                  </p>
                </div>
                <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0 text-muted-foreground">
                  <Link to={transactionsPath({}, period)}>Ver todas</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {latestLoading ? (
                  <div className="space-y-3" aria-label="Carregando últimas transações">
                    {[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
                  </div>
                ) : latestError ? (
                  <QueryErrorState title="Não foi possível carregar as transações" description="" className="py-6" onRetry={() => refetchLatest()} />
                ) : latestTransactions.length === 0 ? (
                  <EmptyState
                    title="Nenhuma transação neste mês"
                    description="Lance um gasto ou uma receita pelo botão Nova transação."
                    className="py-6"
                  />
                ) : (
                  <ul className="divide-y">
                    {latestTransactions.map(tx => (
                      <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">{tx.description}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {formatDate(tx.purchaseDate ?? tx.transactionDate)}{tx.category ? ` · ${tx.category}` : ""}
                          </p>
                        </div>
                        <span className={cn("num shrink-0 text-sm font-medium", tx.type === "income" ? "text-positive" : "text-negative")}>
                          {tx.type === "income" ? "+" : "−"}{formatCurrency(tx.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <ForecastCard />
            <CommitmentsCard />

            {insightsLocked ? (
              <UpgradeRequiredCard compact title="Insights" description="Sugestões da IA disponíveis nos planos pagos" />
            ) : (
            <Card>
              <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
                <div>
                  <CardTitle>Insights</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">Sugestões da IA para suas finanças</p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="-mr-2 -mt-1 h-8 w-8 shrink-0 text-muted-foreground"
                  onClick={handleGenerateInsights}
                  disabled={generateInsights.isPending}
                  aria-label="Gerar novos insights"
                >
                  <RefreshCw className={cn("h-4 w-4", generateInsights.isPending && "animate-spin")} />
                </Button>
              </CardHeader>
              <CardContent>
                <AiConsentNotice feature="insights" className="mb-4" />
                {insightsLoading || generateInsights.isPending ? (
                  <div className="space-y-5">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="space-y-2">
                        <Skeleton className="h-4 w-24" />
                        <Skeleton className="h-3 w-full" />
                        <Skeleton className="h-3 w-4/5" />
                      </div>
                    ))}
                  </div>
                ) : insightsError ? (
                  <QueryErrorState
                    title="Não foi possível carregar os insights"
                    description=""
                    className="py-6"
                    onRetry={() => refetchInsights()}
                  />
                ) : currentInsights.length === 0 ? (
                  <EmptyState
                    title="Nenhum insight gerado ainda"
                    action={
                      <Button variant="outline" size="sm" onClick={handleGenerateInsights}>
                        Gerar agora
                      </Button>
                    }
                  />
                ) : (
                  <ul className="divide-y">
                    {currentInsights.map((insight) => (
                      <InsightItem key={insight.id} insight={insight} />
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
