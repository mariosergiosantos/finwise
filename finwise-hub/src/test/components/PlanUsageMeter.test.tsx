import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PlanUsageMeter, TransactionsLimitHint } from "@/components/settings/PlanUsageMeter";
import { usePlanUsage } from "@/hooks/usePlanUsage";
import { useAuth } from "@/hooks/useAuth";
import { buildUsageRows } from "@/lib/plan-usage";

vi.mock("@/hooks/usePlanUsage");
vi.mock("@/hooks/useAuth");

const features = [
  { featureKey: "transactions_per_month", limit: 50 },
  { featureKey: "budgets_active", limit: 3 },
  { featureKey: "accounts_active", limit: 2 },
];

function withUsage(transactionsThisMonth: number, budgetsActive = 1, accountsActive = 1) {
  const rows = buildUsageRows({ transactionsThisMonth, budgetsActive, accountsActive, goalsActive: 0 }, features);
  vi.mocked(usePlanUsage).mockReturnValue({ rows } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com", currentPlan: { planName: "Gratuito" } } } as never);
});

describe("PlanUsageMeter", () => {
  it("mostra 'X de Y' e uma barra para cada recurso com limite", () => {
    withUsage(32);
    render(<PlanUsageMeter />);

    expect(screen.getByText("Seu uso do plano")).toBeInTheDocument();
    expect(screen.getByText("32 de 50")).toBeInTheDocument();
    expect(screen.getByText("1 de 3")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Transações este mês: 32 de 50" })).toBeInTheDocument();
    expect(screen.queryByText(/chegando no limite|limite atingido/i)).toBeNull();
  });

  it("avisa quando está perto e quando o limite foi atingido", () => {
    withUsage(45, 3);
    render(<PlanUsageMeter />);

    expect(screen.getByText("Está chegando no limite.")).toBeInTheDocument();
    expect(screen.getByText("Limite atingido.")).toBeInTheDocument();
  });

  it("não renderiza nada em plano sem limites (Pro/Família)", () => {
    vi.mocked(usePlanUsage).mockReturnValue({ rows: [] } as never);
    const { container } = render(<PlanUsageMeter />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe("TransactionsLimitHint", () => {
  function renderHint() {
    return render(<MemoryRouter><TransactionsLimitHint /></MemoryRouter>);
  }

  it("fica quieto enquanto há folga", () => {
    withUsage(10);
    const { container } = renderHint();
    expect(container).toBeEmptyDOMElement();
  });

  it("perto do limite diz quanto já usou e leva aos planos", () => {
    withUsage(42);
    renderHint();

    expect(screen.getByRole("status")).toHaveTextContent("Você usou 42 das 50 transações deste mês do plano Gratuito.");
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/settings?tab=plan");
  });

  it("usa o nome do plano da pessoa, em vez de assumir o Gratuito", () => {
    vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com", currentPlan: { planName: "Pro" } } } as never);
    withUsage(42);
    renderHint();

    expect(screen.getByRole("status")).toHaveTextContent("do plano Pro.");
  });

  it("no limite, diz que acabou", () => {
    withUsage(50);
    renderHint();

    expect(screen.getByRole("status")).toHaveTextContent("Você usou as 50 transações deste mês");
  });

  it("só olha as transações: outro recurso no limite não dispara o aviso", () => {
    withUsage(5, 3, 2);
    const { container } = renderHint();
    expect(container).toBeEmptyDOMElement();
  });
});
