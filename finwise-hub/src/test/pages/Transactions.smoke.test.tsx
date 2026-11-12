import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  useTransactions,
  useTransactionsSummary,
  useCreateTransaction,
  useUpdateTransaction,
  useDeleteTransaction,
} from "@/hooks/useTransactions";
import { useAccounts } from "@/hooks/useAccounts";
import Transactions from "@/pages/Transactions";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useTransactions");
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useAccounts: vi.fn(), useOwnAccounts: vi.fn(() => ({ data: [] })) };
});

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const mockUser = { id: "u1", email: "test@test.com" };
const mockTransactions = [
  {
    id: "t1", description: "Supermercado", amount: 250.5,
    type: "expense" as const, category: "Alimentação", subCategory: "Supermercado",
    transactionDate: "2026-04-01", status: "confirmed" as const,
  },
  {
    id: "t2", description: "Salário", amount: 5000,
    type: "income" as const, category: "Receitas", subCategory: "Salário/Pró-labore",
    transactionDate: "2026-04-05", status: "confirmed" as const,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useTransactions).mockReturnValue(
    q({ data: mockTransactions, meta: { page: 1, limit: 20, total: mockTransactions.length } })
  );
  vi.mocked(useTransactionsSummary).mockReturnValue(
    q({
      totalExpenses: 250.5,
      totalIncome: 5000,
      balance: 4749.5,
      categoryBreakdown: [{ name: "AlimentaÃ§Ã£o", total: 250.5 }],
    })
  );
  vi.mocked(useCreateTransaction).mockReturnValue(m());
  vi.mocked(useUpdateTransaction).mockReturnValue(m());
  vi.mocked(useDeleteTransaction).mockReturnValue(m());
  vi.mocked(useAccounts).mockReturnValue(q([]));
});

describe("Transactions page — transacoes conectadas", () => {
  const connected = {
    ...mockTransactions[0],
    id: "t3",
    description: "Compra no banco",
    source: "open_finance" as const,
    excludedFromTotals: false,
  };

  beforeEach(() => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [connected], meta: { page: 1, limit: 20, total: 1 } }));
  });

  it("nao oferece excluir", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: "Excluir transação" })).toBeNull();
  });

  it("trava os dados do banco e oferece tirar dos totais ao editar", async () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Editar transação" }));

    expect(screen.getByPlaceholderText("Ex: Supermercado")).toBeDisabled();
    expect(screen.getByRole("switch", { name: /não contar nos totais/i })).toBeDefined();
  });

  it("transacao manual segue editavel e sem a opcao de totais", async () => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [mockTransactions[0]], meta: { page: 1, limit: 20, total: 1 } }));
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Editar transação" }));

    expect(screen.getByPlaceholderText("Ex: Supermercado")).not.toBeDisabled();
    expect(screen.queryByRole("switch", { name: /não contar nos totais/i })).toBeNull();
  });
});

describe("Transactions page — smoke tests", () => {
  it("renders without crashing", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeDefined();
  });

  it("renders with transaction data", () => {
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders loading state", () => {
    vi.mocked(useTransactions).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders empty transaction list", () => {
    vi.mocked(useTransactions).mockReturnValue(
      q({ data: [], meta: { page: 1, limit: 20, total: 0 } })
    );
    vi.mocked(useTransactionsSummary).mockReturnValue(
      q({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] })
    );
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });
});
