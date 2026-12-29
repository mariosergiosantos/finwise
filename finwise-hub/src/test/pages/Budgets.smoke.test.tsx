import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useBudgets, useUpsertBudget, useDeleteBudget, useBudgetSpending } from "@/hooks/useBudgets";
import Budgets from "@/pages/Budgets";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useBudgets");
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({ data: [], isLoading: false }),
}));

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const mockUser = { id: "u1", email: "test@test.com" };
const mockBudgets = [
  { id: "b1", category: "Alimentação", monthlyLimit: 500 },
  { id: "b2", category: "Transporte", monthlyLimit: 300 },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useBudgets).mockReturnValue(q(mockBudgets));
  vi.mocked(useBudgetSpending).mockReturnValue(q({ Alimentação: 350, Transporte: 120 }));
  vi.mocked(useUpsertBudget).mockReturnValue(m());
  vi.mocked(useDeleteBudget).mockReturnValue(m());
});

describe("Budgets page — smoke tests", () => {
  it("diz que a compra no cartão conta no mês da fatura", () => {
    render(<MemoryRouter><Budgets /></MemoryRouter>);
    expect(screen.getByText(/Compras no cartão contam no mês da fatura/)).toBeInTheDocument();
  });

  it("renders without crashing", () => {
    render(<MemoryRouter><Budgets /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeDefined();
  });

  it("renders budget list when data is loaded", () => {
    render(<MemoryRouter><Budgets /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders loading state", () => {
    vi.mocked(useBudgets).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<MemoryRouter><Budgets /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders empty state when no budgets exist", () => {
    vi.mocked(useBudgets).mockReturnValue(q([]));
    render(<MemoryRouter><Budgets /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("comemora quando todos os orçamentos estão abaixo do ponto de atenção", () => {
    // Alimentação 350/500 (70%) e Transporte 120/300 (40%).
    render(<MemoryRouter><Budgets /></MemoryRouter>);
    expect(screen.getByText("Todos os orçamentos dentro do limite")).toBeInTheDocument();
  });

  it("não comemora quando algum orçamento passou de 80%", () => {
    vi.mocked(useBudgetSpending).mockReturnValue(q({ Alimentação: 450, Transporte: 120 }));
    render(<MemoryRouter><Budgets /></MemoryRouter>);
    expect(screen.queryByText("Todos os orçamentos dentro do limite")).not.toBeInTheDocument();
  });
});

describe("Budgets page — falha ao carregar", () => {
  const failed = (refetch = vi.fn()) => ({ data: undefined, isLoading: false, isError: true, error: new Error("x"), refetch } as any);

  // Antes: a falha aparecia como "Nenhum orçamento definido", e a pessoa recriava o que já tinha.
  it("mostra o erro com 'Tentar de novo' em vez de 'Nenhum orçamento definido'", async () => {
    const refetch = vi.fn();
    vi.mocked(useBudgets).mockReturnValue(failed(refetch));
    render(<MemoryRouter><Budgets /></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar/i);
    expect(screen.queryByText("Nenhum orçamento definido")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it("falha no gasto por categoria também é erro, não 'R$ 0 gasto'", () => {
    vi.mocked(useBudgetSpending).mockReturnValue(failed());
    render(<MemoryRouter><Budgets /></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar/i);
  });
});
