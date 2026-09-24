import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Analysis from "@/pages/Analysis";
import { useAnalyticsOverview } from "@/hooks/useAnalytics";
import { ApiError } from "@/lib/api";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({
    children,
    title,
    subtitle,
  }: {
    children: React.ReactNode;
    title: string;
    subtitle?: string;
  }) => (
    <div data-testid="layout">
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children}
    </div>
  ),
}));

vi.mock("recharts", () => ({
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  Legend: () => null,
}));

vi.mock("@/hooks/useAnalytics");

const q = (data: unknown, isLoading = false) =>
  ({ data, isLoading, isError: false, error: null } as any);

const mockOverview = {
  period: { month: 5, year: 2026 },
  totalSpent: 3200,
  totalIncome: 8000,
  financialRule: {
    totalIncome: 8000,
    essential: 3500,
    lifestyle: 1600,
    savings: 2900,
    essentialPercent: 44,
    lifestylePercent: 20,
    savingsPercent: 36,
  },
  healthGoal: {
    score: 92,
    status: "excellent" as const,
    details: {
      essentialOk: true,
      lifestyleOk: true,
      savingsOk: true,
    },
  },
  saasAnalysis: [
    {
      name: "Netflix",
      lastAmount: 39.9,
      nextExpectedDate: "2026-06-01",
      status: "active",
    },
  ],
  budgetAccuracy: [
    {
      category: "Mercado",
      budgetLimit: 700,
      actualSpent: 650,
      remaining: 50,
      varianceAmount: 50,
      variancePercentage: 92.85,
      isOverBudget: false,
    },
  ],
  spendingByCategory: [{ category: "Mercado", amount: 650, percentage: 20 }],
  topSubcategories: [{ subcategory: "Supermercado", category: "Mercado", amount: 650, percentage: 20 }],
  spendingByInstitution: [{ institution: "Nubank", amount: 1500, percentage: 46 }],
};

describe("Analysis page — smoke tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAnalyticsOverview).mockReturnValue(q(mockOverview));
  });

  it("renders the overview with analytics data", () => {
    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.getByTestId("layout")).toBeInTheDocument();
    expect(screen.getByText("Netflix")).toBeInTheDocument();
    expect(screen.getByText("Saldo R$ 50,00")).toBeInTheDocument();
  });

  it("renders loading placeholders", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q(undefined, true));

    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.getByTestId("layout")).toBeInTheDocument();
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders the no-income fallback", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(
      q({
        ...mockOverview,
        totalIncome: 0,
        financialRule: { ...mockOverview.financialRule, totalIncome: 0 },
        healthGoal: null,
      }),
    );

    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.getByText(/Nenhuma receita registrada/i)).toBeInTheDocument();
    expect(screen.getByText(/Registre receitas/i)).toBeInTheDocument();
  });

  it("renders empty states for subscriptions, budget, and charts", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(
      q({
        ...mockOverview,
        saasAnalysis: [],
        budgetAccuracy: [],
        spendingByCategory: [],
        topSubcategories: [],
        spendingByInstitution: [],
      }),
    );

    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.getByText("Nenhuma assinatura recorrente identificada.")).toBeInTheDocument();
    expect(screen.getByText(/Nenhum gasto encontrado/i)).toBeInTheDocument();
    expect(screen.getByText(/Nenhuma subcategoria identificada/i)).toBeInTheDocument();
    expect(screen.getByText(/Dados de institui/i)).toBeInTheDocument();
  });

  // /analytics/overview é feature paga (Análises Avançadas), de propósito. Antes desta
  // correção, a página não tratava o erro: `data` ficava undefined e todo card renderizava
  // como se o usuário simplesmente não tivesse gastos ou receitas — para alguém com
  // transações reais no período, isso é enganoso. Deve mostrar um convite pra upgrade.
  it("mostra convite para upgrade quando a API recusa por falta do plano (402)", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new ApiError("Esta funcionalidade requer um plano superior.", 402, {
        featureKey: "advanced_analytics",
      }),
    } as any);

    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.getByText(/disponível nos planos pagos/i)).toBeInTheDocument();
    expect(screen.getByText(/requer um plano superior/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /upgrade|planos/i })).toHaveAttribute(
      "href",
      "/settings?tab=plan",
    );
    // Nao deve fingir que ha dados: os cards de metricas nao aparecem.
    expect(screen.queryByText("Netflix")).not.toBeInTheDocument();
  });

  it("não mostra o convite de upgrade para outros tipos de erro", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new ApiError("Erro interno", 500, null),
    } as any);

    render(<MemoryRouter><Analysis /></MemoryRouter>);

    expect(screen.queryByRole("link", { name: /upgrade|planos/i })).not.toBeInTheDocument();
  });
});
