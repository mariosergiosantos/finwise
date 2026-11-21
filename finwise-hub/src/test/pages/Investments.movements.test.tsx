import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Investments from "@/pages/Investments";
import { useAuth } from "@/hooks/useAuth";
import {
  useCreateInvestment,
  useDeleteInvestment,
  useInvestments,
  useInvestmentsSummary,
  useUpdateInvestment,
} from "@/hooks/useInvestments";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("recharts", () => ({
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: () => null,
  Legend: () => null,
}));
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [], isLoading: false }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useAccounts", () => ({
  useAccounts: () => ({ data: [] }),
  useOwnAccounts: () => ({ data: [] }),
}));
// O diálogo tem teste próprio; aqui só importa quando a tela o abre e para qual posição.
vi.mock("@/components/investments/InvestmentMovementsDialog", () => ({
  InvestmentMovementsDialog: ({ investment, onClose }: { investment: { name: string }; onClose: () => void }) => (
    <div role="dialog">
      Movimentos de {investment.name}
      <button type="button" onClick={onClose}>fechar-movimentos</button>
    </div>
  ),
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useInvestments");
vi.mock("@/hooks/use-toast");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const position = (overrides: Record<string, unknown>) => ({
  id: "i1",
  name: "CDB Banco X",
  type: "fixed_income",
  institution: "Itaú",
  amount: 1000,
  currentValue: 1100,
  startDate: "2026-01-10",
  status: "active",
  ...overrides,
});

function mockList(rows: unknown[]) {
  vi.mocked(useInvestments).mockReturnValue(q({ data: rows, meta: { page: 1, limit: 20, total: rows.length } }));
}

describe("Investments page — movimentos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    vi.mocked(useInvestmentsSummary).mockReturnValue(
      q({ totalInvested: 1000, totalCurrentValue: 1100, totalReturns: 100, returnPercentage: 10, count: 1, byType: {}, byInstitution: {} }),
    );
    vi.mocked(useCreateInvestment).mockReturnValue(m());
    vi.mocked(useUpdateInvestment).mockReturnValue(m());
    vi.mocked(useDeleteInvestment).mockReturnValue(m());
    vi.mocked(useToast).mockReturnValue({ toast: vi.fn() } as any);
  });

  it("abre os movimentos da posição pelo botão Movimentar e fecha de novo", () => {
    mockList([position({})]);
    render(<MemoryRouter><Investments /></MemoryRouter>);

    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Movimentar CDB Banco X" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Movimentos de CDB Banco X");

    fireEvent.click(screen.getByRole("button", { name: "fechar-movimentos" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("posição conectada ao banco não tem Movimentar: o valor vem da sincronização", () => {
    mockList([position({ source: "open_finance" })]);
    render(<MemoryRouter><Investments /></MemoryRouter>);

    expect(screen.queryByRole("button", { name: /Movimentar/ })).toBeNull();
    expect(screen.getByText("Conectado")).toBeInTheDocument();
  });
});
