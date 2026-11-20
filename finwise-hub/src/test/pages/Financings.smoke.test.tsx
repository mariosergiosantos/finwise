import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  useFinancings,
  useCreateFinancing,
  useUpdateFinancing,
  useDeleteFinancing,
  useUpdateFinancing,
  usePayFinancingInstallment,
  useFinancingsSummary,
} from "@/hooks/useFinancings";
import Financings from "@/pages/Financings";
import { ApiError } from "@/lib/api";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useFinancings");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const mockUser = { id: "u1", email: "test@test.com" };
const mockFinancings = [
  {
    id: "f1", name: "Financiamento Carro", type: "vehicle",
    institution: "Itaú", total_amount: 40000, outstanding_amount: 30000,
    monthly_payment: 1200, installments_total: 36, installments_paid: 6,
    start_date: "2024-01-01", status: "active",
  },
];
const mockSummary = { totalDebt: 40000, monthlyPayment: 1200, totalPaid: 7200, remainingInstallments: 30 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useFinancings).mockReturnValue(q(mockFinancings));
  vi.mocked(useFinancingsSummary).mockReturnValue(q(mockSummary));
  vi.mocked(useCreateFinancing).mockReturnValue(m());
  vi.mocked(useUpdateFinancing).mockReturnValue(m());
  vi.mocked(useDeleteFinancing).mockReturnValue(m());
  vi.mocked(useUpdateFinancing).mockReturnValue(m());
  vi.mocked(usePayFinancingInstallment).mockReturnValue(m());
});

describe("Financings page — smoke tests", () => {
  it("renders without crashing", () => {
    render(<MemoryRouter><Financings /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeDefined();
  });

  it("renders with financing data", () => {
    render(<MemoryRouter><Financings /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders loading state", () => {
    vi.mocked(useFinancings).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<MemoryRouter><Financings /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders empty list gracefully", () => {
    vi.mocked(useFinancings).mockReturnValue(q([]));
    vi.mocked(useFinancingsSummary).mockReturnValue(q({}));
    render(<MemoryRouter><Financings /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("mostra o convite de upgrade quando o plano não inclui patrimônio (402)", () => {
    const upgrade = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
    } as any;
    vi.mocked(useFinancings).mockReturnValue(upgrade);
    vi.mocked(useFinancingsSummary).mockReturnValue(upgrade);

    render(<MemoryRouter><Financings /></MemoryRouter>);

    expect(screen.getByText(/financiamentos disponíveis nos planos pagos/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ver planos e fazer upgrade/i })).toHaveAttribute("href", "/settings?tab=plan");
    expect(screen.queryByText("Financiamento Carro")).not.toBeInTheDocument();
  });

  it("não mostra o convite de upgrade para outros erros", () => {
    vi.mocked(useFinancingsSummary).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new ApiError("Erro interno", 500, null),
    } as any);

    render(<MemoryRouter><Financings /></MemoryRouter>);

    expect(screen.queryByText(/disponíveis nos planos pagos/i)).not.toBeInTheDocument();
  });
});


describe("Financings page — falha ao carregar", () => {
  // Antes a falha aparecia como "Nenhum financiamento cadastrado", e a pessoa achava que tinha perdido o que cadastrou.
  it("mostra o erro com 'Tentar de novo' em vez de 'Nenhum financiamento cadastrado'", () => {
    const refetch = vi.fn();
    vi.mocked(useFinancings).mockReturnValue(({ data: undefined, isLoading: false, isError: true, error: new Error("boom"), refetch } as any));
    render(<MemoryRouter><Financings /></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar os financiamentos/i);
    expect(screen.queryByText("Nenhum financiamento cadastrado")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });
});
