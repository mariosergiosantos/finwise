import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  CategoryBreakdownChart,
  CategoryBreakdownTooltip,
} from "@/components/transactions/CategoryBreakdownChart";
import { normalizeCategoryBreakdown } from "@/components/transactions/category-breakdown";
import { ValuesVisibilityProvider } from "@/hooks/useValuesVisibility";

const barChartCalls: Array<{ data: unknown[]; bars: Array<{ dataKey: string; name: string }> }> = [];
let currentBars: Array<{ dataKey: string; name: string }> = [];

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div data-testid="responsive-container">{children}</div>,
  BarChart: ({ data, children }: { data: unknown[]; children: ReactNode }) => {
    currentBars = [];
    const el = <div data-testid="bar-chart">{children}</div>;
    barChartCalls.push({ data, bars: currentBars });
    return el;
  },
  Bar: ({ dataKey, name }: { dataKey: string; name: string }) => {
    currentBars.push({ dataKey, name });
    return <div data-testid={`bar-${dataKey}`} data-name={name} />;
  },
  XAxis: ({ tickFormatter }: { tickFormatter?: (v: number) => string }) => (
    <span data-testid="x-axis">{tickFormatter ? tickFormatter(1000) : null}</span>
  ),
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
}));

function renderWithVisibility(ui: ReactNode) {
  return render(<ValuesVisibilityProvider>{ui}</ValuesVisibilityProvider>);
}

beforeEach(() => {
  barChartCalls.length = 0;
  currentBars = [];
});

describe("normalizeCategoryBreakdown", () => {
  it("preserva income e expense quando fornecidos e usa total como fallback de despesa", () => {
    expect(
      normalizeCategoryBreakdown([
        { name: "Receitas", total: 5000, income: 5000, expense: 0 },
        { name: "Outros", total: 540, income: 500, expense: 40 },
        { name: "Alimentação", total: 250.5 },
        { name: "Salário", total: 3000, income: 3000 },
      ]),
    ).toEqual([
      { name: "Receitas", total: 5000, income: 5000, expense: 0 },
      { name: "Outros", total: 540, income: 500, expense: 40 },
      { name: "Alimentação", total: 250.5, income: 0, expense: 250.5 },
      { name: "Salário", total: 3000, income: 3000, expense: 0 },
    ]);
  });
});

describe("CategoryBreakdownChart", () => {
  it("exibe título, legenda de Entradas e Saídas e ambas as barras com receitas e despesas", () => {
    renderWithVisibility(
      <CategoryBreakdownChart
        items={[
          { name: "Receitas", total: 5000, income: 5000, expense: 0 },
          { name: "Alimentação", total: 250.5, income: 0, expense: 250.5 },
        ]}
      />,
    );

    expect(screen.getByText("Receitas e gastos por categoria")).toBeInTheDocument();
    expect(screen.getByText("Entradas")).toBeInTheDocument();
    expect(screen.getByText("Saídas")).toBeInTheDocument();
    expect(screen.getByTestId("bar-income")).toHaveAttribute("data-name", "Entradas");
    expect(screen.getByTestId("bar-expense")).toHaveAttribute("data-name", "Saídas");
    expect(barChartCalls[0]?.data).toEqual([
      { name: "Receitas", total: 5000, income: 5000, expense: 0 },
      { name: "Alimentação", total: 250.5, income: 0, expense: 250.5 },
    ]);
  });

  it("mostra estado vazio quando não há movimentações", () => {
    renderWithVisibility(<CategoryBreakdownChart items={[]} />);

    expect(screen.getByText("Sem movimentações no período")).toBeInTheDocument();
    expect(screen.queryByTestId("bar-chart")).toBeNull();
  });

  it("mostra skeleton enquanto carrega", () => {
    const { container } = renderWithVisibility(<CategoryBreakdownChart items={[]} loading />);

    expect(screen.queryByText("Sem movimentações no período")).toBeNull();
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
  });
});

describe("CategoryBreakdownTooltip", () => {
  it("omite séries zeradas e mostra apenas as séries com valor positivo", () => {
    renderWithVisibility(
      <CategoryBreakdownTooltip
        active
        label="Receitas"
        payload={[
          { dataKey: "income", value: 5000 },
          { dataKey: "expense", value: 0 },
        ]}
      />,
    );

    expect(screen.getByText("Receitas")).toBeInTheDocument();
    expect(screen.getByText("Entradas")).toBeInTheDocument();
    expect(screen.getByText(/5\.000,00/)).toBeInTheDocument();
    expect(screen.queryByText("Saídas")).toBeNull();
  });

  it("exibe Entradas e Saídas quando a categoria possui ambos", () => {
    renderWithVisibility(
      <CategoryBreakdownTooltip
        active
        label="Outros"
        payload={[
          { dataKey: "income", value: 500 },
          { dataKey: "expense", value: 40 },
        ]}
      />,
    );

    expect(screen.getByText("Outros")).toBeInTheDocument();
    expect(screen.getByText("Entradas")).toBeInTheDocument();
    expect(screen.getByText("Saídas")).toBeInTheDocument();
    expect(screen.getByText(/500,00/)).toBeInTheDocument();
    expect(screen.getByText(/40,00/)).toBeInTheDocument();
  });

  it("não renderiza quando inativo", () => {
    const { container } = renderWithVisibility(<CategoryBreakdownTooltip active={false} payload={[]} label="Outros" />);
    expect(container).toBeEmptyDOMElement();
  });
});
