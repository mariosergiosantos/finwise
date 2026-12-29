import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useDashboardData } from "@/hooks/useDashboard";
import { useBudgets, useBudgetSpending } from "@/hooks/useBudgets";
import { useConsents, useUpdateConsents } from "@/hooks/usePrivacy";
import { useAIInsights, useGenerateAIInsights } from "@/hooks/useAnalytics";
import { useInvestmentsSummary } from "@/hooks/useInvestments";
import { useFinancingsSummary } from "@/hooks/useFinancings";
import { useAccountsSummary } from "@/hooks/useAccounts";
import { useGoalsSummary } from "@/hooks/useGoals";
import { useTransactions } from "@/hooks/useTransactions";
import { useCompleteOnboardingStep, useDismissOnboarding } from "@/hooks/useOnboarding";
import Dashboard from "@/pages/Dashboard";
import { ApiError } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { currentPeriod, previousPeriod } from "@/lib/period";
import { ValuesVisibilityProvider } from "@/hooks/useValuesVisibility";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("recharts", () => ({
  BarChart: ({ children }: any) => <div>{children}</div>,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
}));
vi.mock("@/components/open-finance/CommitmentsCard", () => ({
  CommitmentsCard: () => <div data-testid="commitments" />,
}));
vi.mock("@/components/dashboard/ForecastCard", () => ({
  ForecastCard: () => <div data-testid="forecast-card" />,
}));
vi.mock("@/components/dashboard/NetWorthChart", () => ({
  NetWorthChart: () => <div data-testid="net-worth-chart" />,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/use-toast");
const toast = vi.fn();
vi.mock("@/hooks/useDashboard");
vi.mock("@/hooks/useBudgets");
vi.mock("@/hooks/usePrivacy");
vi.mock("@/hooks/useAnalytics");
vi.mock("@/hooks/useInvestments");
vi.mock("@/hooks/useFinancings");
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useAccountsSummary: vi.fn() };
});
vi.mock("@/hooks/useGoals", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useGoals")>("@/hooks/useGoals");
  return { ...actual, useGoalsSummary: vi.fn() };
});
// Usados pelo checklist de onboarding renderizado no topo do Dashboard.
vi.mock("@/hooks/useTransactions", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useTransactions")>("@/hooks/useTransactions");
  return { ...actual, useTransactions: vi.fn() };
});
vi.mock("@/hooks/useOnboarding", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useOnboarding")>("@/hooks/useOnboarding");
  return { ...actual, useCompleteOnboardingStep: vi.fn(), useDismissOnboarding: vi.fn() };
});

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null, isFetching: false } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const mockUser = { id: "u1", email: "test@test.com" };
const mockDashboard = {
  income: 5000,
  expenses: 3000,
  balance: 2000,
  cashFlow: [
    { month: "Jan", income: 5000, expenses: 3000 },
    { month: "Feb", income: 6000, expenses: 3500 },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useConsents).mockReturnValue({ data: { aiProcessing: true } } as never);
  vi.mocked(useUpdateConsents).mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
  vi.mocked(useToast).mockReturnValue({ toast } as any);
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useDashboardData).mockReturnValue(q(mockDashboard));
  vi.mocked(useBudgets).mockReturnValue(q([
    { id: "b1", category: "Alimentação", monthlyLimit: 500 },
  ]));
  vi.mocked(useBudgetSpending).mockReturnValue(q({ Alimentação: 350 }));
  vi.mocked(useAIInsights).mockReturnValue(q([
    { id: "1", type: "saving", title: "Economize", description: "Reduza gastos", savingsAmount: 200 },
  ]));
  vi.mocked(useGenerateAIInsights).mockReturnValue(m());
  vi.mocked(useInvestmentsSummary).mockReturnValue(q({ totalInvested: 10000, currentValue: 11000, returnRate: 10, activeCount: 3 }));
  vi.mocked(useFinancingsSummary).mockReturnValue(q({ totalDebt: 50000, monthlyPayment: 1500, totalPaid: 10000, remainingInstallments: 24 }));
  vi.mocked(useAccountsSummary).mockReturnValue(q({ totalBalance: 1200, accounts: [] }));
  vi.mocked(useGoalsSummary).mockReturnValue(q({ totalGoals: 2, activeCount: 1, completedCount: 1, totalCurrentAmount: 4000, totalTargetAmount: 10000, goals: [] }));
  vi.mocked(useTransactions).mockReturnValue(q({ data: [], meta: { page: 1, limit: 1, total: 12 } }));
  vi.mocked(useCompleteOnboardingStep).mockReturnValue(m());
  vi.mocked(useDismissOnboarding).mockReturnValue(m());
});

describe("Dashboard page — smoke tests", () => {
  it("diz que a compra no cartão conta no mês da fatura", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByText(/Compras no cartão contam no mês da fatura/)).toBeInTheDocument();
  });

  it("renders without crashing", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeDefined();
  });

  it("renders when user is logged in with real data", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders loading skeletons when dashboard data is loading", () => {
    vi.mocked(useDashboardData).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders with empty data gracefully", () => {
    vi.mocked(useDashboardData).mockReturnValue(q({ income: 0, expenses: 0, balance: 0, cashFlow: [] }));
    vi.mocked(useBudgets).mockReturnValue(q([]));
    vi.mocked(useAIInsights).mockReturnValue(q([]));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders when user is null (uses mock data fallback)", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("mostra a evolução do patrimônio abaixo do resumo", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByTestId("net-worth-chart")).toBeInTheDocument();
  });

  it("mostra um único convite de upgrade no lugar do patrimônio quando o plano não inclui (402)", () => {
    const locked = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
    } as any;
    vi.mocked(useInvestmentsSummary).mockReturnValue(locked);
    vi.mocked(useFinancingsSummary).mockReturnValue(locked);

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    // Um aviso só, e não um card trancado para cada métrica indisponível.
    expect(screen.getAllByText("Disponível nos planos pagos")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/settings?tab=plan");
    expect(screen.queryByText("Patrimônio líquido")).not.toBeInTheDocument();
    expect(screen.queryByText("Saldo + Invest - Dívidas")).not.toBeInTheDocument();
    expect(screen.getByText("Saldo em Conta")).toBeInTheDocument();
  });

  it("no plano sem IA, o card de Insights vira convite de upgrade", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { ...mockUser, currentPlan: { features: [{ featureKey: "transactions_per_month", limit: 50 }] } },
      loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn(),
    } as any);
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getByText("Sugestões da IA disponíveis nos planos pagos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Gerar novos insights" })).not.toBeInTheDocument();
  });

  it("mostra o erro quando gerar insights falha, em vez de não fazer nada", async () => {
    const mutate = vi.fn((_vars: unknown, options?: { onError?: (e: Error) => void }) =>
      options?.onError?.(new Error("Ative o processamento por IA nas configurações de privacidade.")),
    );
    vi.mocked(useGenerateAIInsights).mockReturnValue({ mutate, mutateAsync: vi.fn(), isPending: false } as any);
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Gerar novos insights" }));

    expect(mutate).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      title: "Não foi possível gerar os insights",
      description: "Ative o processamento por IA nas configurações de privacidade.",
      variant: "destructive",
    }));
  });

  it("começa no mês atual e busca totais e orçamentos dele", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    const period = currentPeriod();
    expect(vi.mocked(useDashboardData)).toHaveBeenLastCalledWith(period);
    expect(vi.mocked(useBudgets)).toHaveBeenCalledWith(period.month, period.year);
    expect(vi.mocked(useBudgetSpending)).toHaveBeenCalledWith(period.month, period.year);
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeDisabled();
    expect(screen.queryByText(/mostram a situação de hoje/)).not.toBeInTheDocument();
  });

  it("voltar um mês refaz as consultas com o mês anterior e avisa que os saldos são de hoje", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));

    const previous = previousPeriod(currentPeriod());
    expect(vi.mocked(useDashboardData)).toHaveBeenLastCalledWith(previous);
    expect(vi.mocked(useBudgets)).toHaveBeenCalledWith(previous.month, previous.year);
    expect(vi.mocked(useBudgetSpending)).toHaveBeenCalledWith(previous.month, previous.year);
    expect(screen.getByText(/Saldos, investimentos e dívidas mostram a situação de hoje/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Próximo mês" })).not.toBeDisabled();
  });

  it("'Mês atual' volta ao mês de hoje", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));

    fireEvent.click(screen.getByRole("button", { name: "Mês atual" }));

    expect(vi.mocked(useDashboardData)).toHaveBeenLastCalledWith(currentPeriod());
    expect(screen.queryByText(/mostram a situação de hoje/)).not.toBeInTheDocument();
  });

  it("compara entradas, saídas e resultado com o mês anterior", () => {
    vi.mocked(useDashboardData).mockReturnValue(q({
      income: 5000, expenses: 3000, balance: 2000,
      previous: { income: 4000, expenses: 3750, balance: 250 },
      cashFlow: [],
    }));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getByText(/\+25% em relação a/)).toBeInTheDocument(); // entradas
    expect(screen.getByText(/−20% em relação a/)).toBeInTheDocument(); // saídas
    expect(screen.getByText(/\+700% em relação a/)).toBeInTheDocument(); // resultado
  });

  describe("cores do fluxo de caixa", () => {
    // O rótulo da métrica é um <p> seguido do valor; a legenda do gráfico usa o mesmo texto em outra tag.
    const valueOf = (label: string) =>
      screen.getAllByText(label).find(el => el.tagName === "P")!.nextElementSibling as HTMLElement;

    it("resultado positivo fica verde; entradas sempre verdes e saídas sempre vermelhas", () => {
      render(<MemoryRouter><Dashboard /></MemoryRouter>);

      expect(valueOf("Resultado do mês").className).toContain("text-positive");
      expect(valueOf("Entradas").className).toContain("text-positive");
      expect(valueOf("Saídas").className).toContain("text-negative");
    });

    it("resultado negativo fica vermelho", () => {
      vi.mocked(useDashboardData).mockReturnValue(q({ ...mockDashboard, income: 1000, expenses: 3000, balance: -2000 }));
      render(<MemoryRouter><Dashboard /></MemoryRouter>);

      expect(valueOf("Resultado do mês").className).toContain("text-negative");
    });

    it("resultado zero fica na cor padrão", () => {
      vi.mocked(useDashboardData).mockReturnValue(q({ ...mockDashboard, income: 0, expenses: 0, balance: 0 }));
      render(<MemoryRouter><Dashboard /></MemoryRouter>);

      const className = valueOf("Resultado do mês").className;
      expect(className).toContain("text-foreground");
      expect(className).not.toContain("text-positive");
      expect(className).not.toContain("text-negative");
    });
  });

  it("sem dados do mês anterior, não mostra comparação", () => {
    vi.mocked(useDashboardData).mockReturnValue(q({ ...mockDashboard, previous: null }));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.queryByText(/em relação a/)).not.toBeInTheDocument();
  });

  it("o mês anterior zerado não inventa percentual", () => {
    vi.mocked(useDashboardData).mockReturnValue(q({
      ...mockDashboard,
      previous: { income: 0, expenses: 0, balance: 0 },
    }));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getAllByText(/Sem dados em .* para comparar/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/[+−]\d+% em relação/)).not.toBeInTheDocument();
  });

  it("calcula o patrimônio com o saldo das contas, e não com o resultado do mês", () => {
    // Resultado do mês (2.000) diferente do saldo das contas (1.200): o patrimônio tem de usar o saldo.
    vi.mocked(useAccountsSummary).mockReturnValue(q({
      totalBalance: 1200,
      accounts: [{ id: "a1", userId: "u1", name: "Conta", type: "checking", initialBalance: 1200, balance: 1200, source: "manual" }],
    }));
    vi.mocked(useInvestmentsSummary).mockReturnValue(q({ totalInvested: 9000, totalCurrentValue: 10000, totalReturns: 1000, returnPercentage: 11.1, byType: {}, byInstitution: {}, count: 1 }));
    vi.mocked(useFinancingsSummary).mockReturnValue(q({ totalDebt: 3000, totalMonthlyPayment: 500, totalPaid: 0, totalInstallmentsRemaining: 6 }));

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    // 1.200 + 10.000 - 3.000 = 8.200 (com o resultado do mês daria 9.000).
    expect(screen.getByText(/R\$\s*8\.200,00/)).toBeInTheDocument();
    expect(screen.queryByText(/R\$\s*9\.000,00/)).not.toBeInTheDocument();
    expect(screen.getByText("1 conta(s) cadastrada(s)")).toBeInTheDocument();
  });

  const withCards = (openBills: number[] = [400]) =>
    q({
      totalBalance: 1200,
      creditCardDebt: 700,
      creditCards: openBills.map((estimatedAmount, i) => ({
        accountId: `c${i}`, connected: true, creditLimit: null, availableCreditLimit: null, usedLimit: 0, outstanding: 0,
        lastClosedBill: null, openBill: { month: "2026-12", estimatedAmount, partial: true },
      })),
      accounts: [
        { id: "a1", userId: "u1", name: "Conta", type: "checking", initialBalance: 1200, balance: 1200, source: "manual" },
        { id: "c1", userId: "u1", name: "Visa", type: "credit_card", initialBalance: 0, balance: -700, source: "open_finance" },
      ],
    });

  it("desconta os cartões do patrimônio e os mostra à parte, sem misturar com as dívidas", () => {
    vi.mocked(useAccountsSummary).mockReturnValue(withCards());
    vi.mocked(useInvestmentsSummary).mockReturnValue(q({ totalInvested: 9000, totalCurrentValue: 10000, totalReturns: 1000, returnPercentage: 11.1, byType: {}, byInstitution: {}, count: 1 }));
    vi.mocked(useFinancingsSummary).mockReturnValue(q({ totalDebt: 3000, totalMonthlyPayment: 500, totalPaid: 0, totalInstallmentsRemaining: 6 }));

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    // 1.200 + 10.000 - 3.000 (financiamentos) - 700 (cartões) = 7.500
    expect(screen.getByText(/R\$\s*7\.500,00/)).toBeInTheDocument();
    expect(screen.getByText("Saldo + Invest - Dívidas - Cartões")).toBeInTheDocument();
    // Dívidas continua sendo só financiamentos
    expect(screen.getByText("Dívidas").closest("div")).toHaveTextContent(/3\.000,00/);
    // o cartão não conta como conta cadastrada
    expect(screen.getByText("1 conta(s) cadastrada(s)")).toBeInTheDocument();
  });

  it("investimentos ficam verdes, dívidas e cartões vermelhos, metas e conta na cor padrão", () => {
    vi.mocked(useAccountsSummary).mockReturnValue(withCards());
    vi.mocked(useInvestmentsSummary).mockReturnValue(q({ totalInvested: 9000, totalCurrentValue: 10000, totalReturns: 1000, returnPercentage: 11.1, byType: {}, byInstitution: {}, count: 1 }));
    vi.mocked(useFinancingsSummary).mockReturnValue(q({ totalDebt: 3000, totalMonthlyPayment: 500, totalPaid: 0, totalInstallmentsRemaining: 6 }));

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    const valueOf = (label: string) => screen.getByText(label).nextElementSibling as HTMLElement;
    expect(valueOf("Investimentos").className).toContain("text-positive");
    expect(valueOf("Dívidas").className).toContain("text-negative");
    expect(valueOf("Cartões de crédito").className).toContain("text-negative");
    expect(valueOf("Metas").className).toContain("text-foreground");
    expect(valueOf("Em conta").className).toContain("text-foreground");
  });

  it("patrimônio líquido positivo fica verde, negativo vermelho e zero na cor padrão", () => {
    const nw = () => screen.getByText("Patrimônio líquido").nextElementSibling as HTMLElement;
    const setWealth = (cash: number, invested: number, debt: number) => {
      vi.mocked(useAccountsSummary).mockReturnValue(q({ totalBalance: cash, accounts: [] }));
      vi.mocked(useInvestmentsSummary).mockReturnValue(q({ totalInvested: invested, totalCurrentValue: invested, totalReturns: 0, returnPercentage: 0, byType: {}, byInstitution: {}, count: 0 }));
      vi.mocked(useFinancingsSummary).mockReturnValue(q({ totalDebt: debt, totalMonthlyPayment: 0, totalPaid: 0, totalInstallmentsRemaining: 0 }));
    };

    setWealth(1200, 10000, 3000);
    const first = render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(nw().className).toContain("text-positive");
    first.unmount();

    setWealth(100, 0, 3000);
    const second = render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(nw().className).toContain("text-negative");
    second.unmount();

    setWealth(3000, 0, 3000);
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    const zero = nw().className;
    expect(zero).toContain("text-foreground");
    expect(zero).not.toContain("text-positive");
    expect(zero).not.toContain("text-negative");
  });

  it("mostra o total em aberto nos cartões com a soma das faturas em aberto", () => {
    vi.mocked(useAccountsSummary).mockReturnValue(withCards([400, 250.5]));

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    const card = screen.getByText("Cartões de crédito").closest("div");
    expect(card).toHaveTextContent(/700,00/);
    expect(card).toHaveTextContent(/Faturas em aberto R\$\s*650,50/);
  });

  it("sem cartão cadastrado, não mostra o bloco de cartões", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.queryByText("Cartões de crédito")).not.toBeInTheDocument();
  });

  it("no plano sem patrimônio (402) o total dos cartões continua visível", () => {
    const locked = {
      data: undefined, isLoading: false, isError: true,
      error: new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
    } as any;
    vi.mocked(useInvestmentsSummary).mockReturnValue(locked);
    vi.mocked(useFinancingsSummary).mockReturnValue(locked);
    vi.mocked(useAccountsSummary).mockReturnValue(withCards());

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getByText("Cartões de crédito").closest("div")).toHaveTextContent(/700,00/);
  });

  it("sem contas cadastradas, oferece o cadastro em vez de inventar um saldo", () => {
    vi.mocked(useAccountsSummary).mockReturnValue(q({ totalBalance: 0, accounts: [] }));

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getByText(/Nenhuma conta cadastrada/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cadastrar" })).toHaveAttribute("href", "/accounts");
  });

  it("mostra a mensagem positiva só quando nenhum orçamento pede atenção", () => {
    // Mock padrão: Alimentação 350 de 500 (70%).
    const { unmount } = render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByText("Todos os orçamentos dentro do limite")).toBeInTheDocument();
    unmount();

    vi.mocked(useBudgetSpending).mockReturnValue(q({ Alimentação: 420 }));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.queryByText("Todos os orçamentos dentro do limite")).not.toBeInTheDocument();
    expect(screen.getByText("Mais próximos do limite neste mês")).toBeInTheDocument();
  });

  it("mantém os valores de patrimônio quando o plano inclui a feature", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.queryByText("Disponível nos planos pagos")).not.toBeInTheDocument();
    expect(screen.getByText("Saldo + Invest - Dívidas")).toBeInTheDocument();
  });
});

describe("Dashboard — card de Insights", () => {
  const renderDashboard = () => render(<MemoryRouter><Dashboard /></MemoryRouter>);
  const insightItem = (title: string) => screen.getByText(title).closest("li") as HTMLElement;

  it("mostra a ação, a etiqueta de conquista e o link para a tela do insight", () => {
    vi.mocked(useAIInsights).mockReturnValue(q([
      {
        id: "i1", type: "achievement", title: "Meta de reserva batida", description: "Você completou a reserva.",
        savingsAmount: "0", action: "Defina a próxima meta de investimento.", priority: 1, signalKind: "goal_reached",
        target: "goals", createdAt: "2026-11-18T10:00:00.000Z",
      },
    ]));
    renderDashboard();

    expect(screen.getByText("Conquista")).toBeInTheDocument();
    expect(screen.getByText("Meta de reserva batida")).toBeInTheDocument();
    expect(screen.getByText("O que fazer:")).toBeInTheDocument();
    expect(screen.getByText("Defina a próxima meta de investimento.")).toBeInTheDocument();
    expect(within(insightItem("Meta de reserva batida")).getByRole("link", { name: "Ver metas" })).toHaveAttribute("href", "/goals");
    expect(screen.queryByText(/Economia:/)).not.toBeInTheDocument();
  });

  it("com os valores ocultos, os insights não mostram o dinheiro escrito no texto da IA", () => {
    localStorage.setItem("finwise-hide-values", "1");
    vi.mocked(useAIInsights).mockReturnValue(q([
      { id: "p", type: "saving", title: "Corte R$ 300 em delivery", description: "Você gastou R$ 1.234,56 neste mês.", action: "Limite a R$ 400,00 por mês.", savingsAmount: 200 },
    ]));

    render(<MemoryRouter><ValuesVisibilityProvider><Dashboard /></ValuesVisibilityProvider></MemoryRouter>);
    localStorage.clear();

    const item = screen.getByText(/Corte/).closest("li") as HTMLElement;
    expect(item).toHaveTextContent("Corte R$ •••••• em delivery");
    expect(item).toHaveTextContent("Você gastou R$ •••••• neste mês.");
    expect(item).toHaveTextContent("Limite a R$ •••••• por mês.");
    expect(item).not.toHaveTextContent(/300|1\.234|400/);
    expect(item).not.toHaveTextContent(/200/);
  });

  it("linha antiga, sem os campos novos, aparece como antes", () => {
    vi.mocked(useAIInsights).mockReturnValue(q([
      { id: "old", type: "saving", title: "Economize", description: "Reduza gastos", savingsAmount: 200 },
    ]));
    renderDashboard();

    expect(screen.getByText("Economia")).toBeInTheDocument();
    expect(screen.getByText("Economize")).toBeInTheDocument();
    expect(screen.getByText("Reduza gastos")).toBeInTheDocument();
    expect(screen.getByText(/Economia: R\$\s*200,00\/ano/)).toBeInTheDocument();
    expect(screen.queryByText("O que fazer:")).not.toBeInTheDocument();
    expect(within(insightItem("Economize")).queryByRole("link")).not.toBeInTheDocument();
  });

  it("target desconhecido não vira link, e tipo desconhecido cai em Dica", () => {
    vi.mocked(useAIInsights).mockReturnValue(q([
      { id: "x", type: "general", title: "Revise a assinatura", description: "Desc", savingsAmount: null, action: null, priority: null, signalKind: null, target: "settings" },
    ]));
    renderDashboard();

    expect(screen.getByText("Dica")).toBeInTheDocument();
    expect(within(insightItem("Revise a assinatura")).queryByRole("link")).not.toBeInTheDocument();
  });

  it("savingsAmount em string (Decimal) mostra o valor por ano", () => {
    vi.mocked(useAIInsights).mockReturnValue(q([
      { id: "s", type: "saving", title: "Corte o streaming duplicado", description: "Desc", savingsAmount: "1200.00", target: "transactions", priority: 2 },
    ]));
    renderDashboard();

    expect(screen.getByText(/Economia: R\$\s*1\.200,00\/ano/)).toBeInTheDocument();
    expect(within(insightItem("Corte o streaming duplicado")).getByRole("link", { name: "Ver transações" })).toHaveAttribute("href", "/transactions");
  });

  it("ordena por priority, com os sem priority no fim", () => {
    vi.mocked(useAIInsights).mockReturnValue(q([
      { id: "a", type: "tip", title: "Sem prioridade", description: "d", savingsAmount: 0 },
      { id: "b", type: "alert", title: "Prioridade 3", description: "d", savingsAmount: 0, priority: 3 },
      { id: "c", type: "alert", title: "Prioridade 1", description: "d", savingsAmount: 0, priority: 1, target: "budgets" },
    ]));
    renderDashboard();

    const items = within(insightItem("Sem prioridade").closest("ul") as HTMLElement).getAllByRole("listitem");
    expect(items.map(li => li.querySelector("p")?.textContent)).toEqual(["Prioridade 1", "Prioridade 3", "Sem prioridade"]);
    expect(screen.getAllByText("Atenção")).toHaveLength(2);
    expect(within(insightItem("Prioridade 1")).getByRole("link", { name: "Ver orçamentos" })).toHaveAttribute("href", "/budgets");
  });
});

describe("Dashboard page — falha ao carregar cards", () => {
  const failed = (refetch = vi.fn()) => ({ data: undefined, isLoading: false, isError: true, error: new Error("x"), refetch } as any);

  // Antes: a falha caía em "Nenhum orçamento definido" + "Criar orçamento", e a pessoa recriava.
  it("orçamentos que falham mostram o erro com 'Tentar de novo', não 'Nenhum orçamento definido'", () => {
    const refetch = vi.fn();
    vi.mocked(useBudgets).mockReturnValue(failed(refetch));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/não foi possível carregar os orçamentos/i);
    expect(screen.queryByText("Nenhum orçamento definido")).toBeNull();

    fireEvent.click(within(alert).getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it("insights que falham mostram o erro, não 'Nenhum insight gerado ainda'", () => {
    vi.mocked(useAIInsights).mockReturnValue(failed());
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar os insights/i);
    expect(screen.queryByText("Nenhum insight gerado ainda")).toBeNull();
  });
});

describe("Dashboard page — consentimento de IA nos insights", () => {
  it("com a IA desligada, o card de Insights pede o consentimento", () => {
    vi.mocked(useConsents).mockReturnValue({ data: { aiProcessing: false } } as never);
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getByRole("region", { name: /consentimento de ia/i })).toHaveTextContent(/insights/i);
  });

  it("com a IA ligada, não mostra o aviso", () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.queryByRole("region", { name: /consentimento de ia/i })).toBeNull();
  });
});

describe("Dashboard page — orçamento leva às transações", () => {
  it("o nome da categoria do orçamento leva às despesas dela", () => {
    vi.mocked(useBudgets).mockReturnValue(q([{ id: "b1", categoryId: "cat-9", category: "Alimentação", monthlyLimit: 500 }]));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getByRole("link", { name: "Alimentação" })).toHaveAttribute("href", "/transactions?categoria=cat-9&tipo=despesa");
  });
});


describe("Dashboard page — falha ao carregar o resumo", () => {
  // Antes: R$ 0,00 em tudo, como se a pessoa não tivesse nada.
  it("avisa e deixa tentar de novo quando o resumo do mês não carrega", () => {
    const refetch = vi.fn();
    vi.mocked(useDashboardData).mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error("x"), refetch } as any);
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    const alert = screen.getByRole("alert", { name: /resumo/i });
    expect(alert).toHaveTextContent(/não foi possível carregar o resumo/i);

    fireEvent.click(within(alert).getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it("falha nas contas também é avisada (o saldo e o patrimônio dependem delas)", () => {
    vi.mocked(useAccountsSummary).mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error("x"), refetch: vi.fn() } as any);
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(screen.getByRole("alert", { name: /resumo/i })).toBeInTheDocument();
  });
});

describe("Dashboard page — últimas transações", () => {
  const tx = (id: string, description: string, amount: number, type: "income" | "expense", date: string, category = "Alimentação") =>
    ({ id, description, amount, type, transactionDate: date, category, status: "confirmed" });

  // O painel mostrava totais e gráficos, mas nenhum lançamento: para ver o que tinha acontecido era preciso ir a Transações.
  function mockLatest(response: unknown) {
    vi.mocked(useTransactions).mockImplementation(((month: string) =>
      month === "all" ? q({ data: [], meta: { page: 1, limit: 1, total: 1 } }) : response) as never);
  }
  const latest = () => screen.getByRole("region", { name: /últimas transações/i });

  it("lista as transações mais recentes do mês em exibição, com valor e data", () => {
    mockLatest(q({
      data: [tx("t1", "Padaria", 12.5, "expense", "2026-11-18T00:00:00.000Z"), tx("t2", "Salário", 5000, "income", "2026-11-05T00:00:00.000Z", "Receitas")],
      meta: { page: 1, limit: 5, total: 2 },
    }));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    const items = within(latest()).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Padaria");
    expect(items[0]).toHaveTextContent("18/11/2026");
    expect(items[0]).toHaveTextContent(/12,50/);
    expect(items[1]).toHaveTextContent("Salário");
  });

  it("despesa recente fica vermelha e receita recente fica verde", () => {
    mockLatest(q({
      data: [tx("t1", "Padaria", 12.5, "expense", "2026-11-18T00:00:00.000Z"), tx("t2", "Salário", 5000, "income", "2026-11-05T00:00:00.000Z", "Receitas")],
      meta: { page: 1, limit: 5, total: 2 },
    }));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    const items = within(latest()).getAllByRole("listitem");
    expect(within(items[0]).getByText(/^−/).className).toContain("text-negative");
    expect(within(items[1]).getByText(/^\+/).className).toContain("text-positive");
  });

  it("pede só as 5 mais recentes do mês escolhido", () => {
    mockLatest(q({ data: [], meta: { page: 1, limit: 5, total: 0 } }));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    const { month, year } = currentPeriod();
    const calls = vi.mocked(useTransactions).mock.calls.filter(([m]) => m !== "all");
    const lastCall = calls[calls.length - 1];
    expect(lastCall).toEqual([String(month), String(year), 1, 5]);
  });

  it("'Ver todas' leva a Transações", () => {
    mockLatest(q({ data: [tx("t1", "Padaria", 12.5, "expense", "2026-11-18T00:00:00.000Z")], meta: { page: 1, limit: 5, total: 9 } }));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(within(latest()).getByRole("link", { name: /ver todas/i })).toHaveAttribute("href", "/transactions");
  });

  it("sem transações no mês, convida a lançar a primeira", () => {
    mockLatest(q({ data: [], meta: { page: 1, limit: 5, total: 0 } }));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(within(latest()).getByText(/nenhuma transação neste mês/i)).toBeInTheDocument();
  });

  it("mostra o carregamento", () => {
    mockLatest({ data: undefined, isLoading: true, isError: false });
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(within(latest()).getByLabelText(/carregando/i)).toBeInTheDocument();
  });

  it("mostra o erro com 'Tentar de novo', não 'nenhuma transação'", () => {
    const refetch = vi.fn();
    mockLatest({ data: undefined, isLoading: false, isError: true, error: new Error("x"), refetch });
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    expect(within(latest()).getByRole("alert")).toHaveTextContent(/não foi possível carregar as transações/i);
    expect(within(latest()).queryByText(/nenhuma transação/i)).toBeNull();
    fireEvent.click(within(latest()).getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });
});
