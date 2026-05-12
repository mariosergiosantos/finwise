import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import Analysis from "@/pages/Analysis";
import { useAnalyticsOverview } from "@/hooks/useAnalytics";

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
    render(<Analysis />);

    expect(screen.getByTestId("layout")).toBeInTheDocument();
    expect(screen.getByText("Netflix")).toBeInTheDocument();
    expect(screen.getByText("Saldo R$ 50,00")).toBeInTheDocument();
  });

  it("renders loading placeholders", () => {
    vi.mocked(useAnalyticsOverview).mockReturnValue(q(undefined, true));

    render(<Analysis />);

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

    render(<Analysis />);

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

    render(<Analysis />);

    expect(screen.getByText("Nenhuma assinatura recorrente identificada.")).toBeInTheDocument();
    expect(screen.getByText(/Nenhum gasto encontrado/i)).toBeInTheDocument();
    expect(screen.getByText(/Nenhuma subcategoria identificada/i)).toBeInTheDocument();
    expect(screen.getByText(/Dados de institui/i)).toBeInTheDocument();
  });
});
