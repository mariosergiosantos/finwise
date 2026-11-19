import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope } from "@/hooks/useDataScope";
import {
  useAccounts,
  useAccountsSummary,
  useArchiveAccount,
  useOwnAccounts,
  useCreateAccount,
  useDeleteAccount,
  useUnarchiveAccount,
  useUpdateAccount,
} from "@/hooks/useAccounts";
import { useBudgets, useBudgetSpending, useDeleteBudget, useUpsertBudget } from "@/hooks/useBudgets";
import {
  useCreateTransaction,
  useCreateTransfer,
  useDeleteTransaction,
  useExportTransactions,
  useTransactions,
  useTransactionsSummary,
  useUpdateTransaction,
} from "@/hooks/useTransactions";
import Accounts from "@/pages/Accounts";
import Budgets from "@/pages/Budgets";
import Transactions from "@/pages/Transactions";

vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ rows: [] }) }));
vi.mock("@/hooks/useOpenFinance", () => ({
  useOpenFinanceConnections: () => ({ enabled: false, connections: [] }),
}));
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/components/institutions/InstitutionSelect", () => ({
  InstitutionSelect: ({ onChange }: { onChange: (id: string | null) => void }) => (
    <button type="button" onClick={() => onChange("inst-1")}>escolher-instituição</button>
  ),
}));
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [], isLoading: false }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useDataScope", () => ({ useDataScope: vi.fn() }));
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return {
    ...actual,
    useAccounts: vi.fn(),
    useOwnAccounts: vi.fn(),
    useAccountsSummary: vi.fn(),
    useCreateAccount: vi.fn(),
    useUpdateAccount: vi.fn(),
    useArchiveAccount: vi.fn(),
    useUnarchiveAccount: vi.fn(),
    useDeleteAccount: vi.fn(),
  };
});
vi.mock("@/hooks/useBudgets");
vi.mock("@/hooks/useTransactions");
vi.mock("@/hooks/useTransferSuggestions", () => ({
  useTransferSuggestions: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useResolveTransferSuggestion: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDismissTransferSuggestions: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useRecurring", () => ({
  useRecurring: () => ({ data: [], isLoading: false }),
  useCreateRecurring: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSetRecurringActive: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteRecurring: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({ data: [], isLoading: false }),
}));

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as never);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn().mockResolvedValue({}), isPending: false } as never);

const familyScope = {
  scope: "family",
  setScope: vi.fn(),
  members: [],
  isFamilyAvailable: true,
  ownerLabel: (userId: string | null | undefined) => (userId === "partner" ? "Parceira" : null),
  isReadOnly: (userId: string | null | undefined) => userId === "partner",
  canShare: true,
};

const account = (overrides: Record<string, unknown>) => ({
  id: "a1", userId: "me", name: "Minha conta", type: "checking", institutionName: null, color: null,
  initialBalance: 0, archivedAt: null, createdAt: "", updatedAt: "", ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "me", email: "me@x.com" }, loading: false } as never);
  vi.mocked(useDataScope).mockReturnValue(familyScope as never);
});

describe("Visão familiar — Contas", () => {
  beforeEach(() => {
    const accounts = [
      account({ id: "a1", sharedWithFamily: true }),
      account({ id: "a2", userId: "partner", name: "Conta da casa", sharedWithFamily: true }),
    ];
    vi.mocked(useAccounts).mockReturnValue(q(accounts));
    vi.mocked(useAccountsSummary).mockReturnValue(q({ totalBalance: 0, accounts: [] }));
    const create = m();
    vi.mocked(useCreateAccount).mockReturnValue(create);
    vi.mocked(useUpdateAccount).mockReturnValue(m());
    vi.mocked(useArchiveAccount).mockReturnValue(m());
    vi.mocked(useUnarchiveAccount).mockReturnValue(m());
    vi.mocked(useDeleteAccount).mockReturnValue(m());
  });

  it("identifica a conta do outro membro e não oferece edição nela", () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    expect(screen.getByText("Parceira")).toBeInTheDocument();
    expect(screen.getByText("Compartilhada")).toBeInTheDocument();
    const partnerCard = screen.getByText("Conta da casa").closest("[data-account-id]") as HTMLElement;
    expect(partnerCard.querySelectorAll("button")).toHaveLength(0);
  });

  it("envia a flag de compartilhamento ao criar uma conta", async () => {
    render(<MemoryRouter><Accounts /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: /Nova Conta/ }));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Cartão Roxo"), { target: { value: "Casa" } });
    fireEvent.click(screen.getByRole("button", { name: "escolher-instituição" }));
    fireEvent.click(screen.getByRole("switch", { name: /Compartilhar com a família/ }));
    fireEvent.click(screen.getByRole("button", { name: "Criar Conta" }));

    await waitFor(() => expect(vi.mocked(useCreateAccount).mock.results[0].value.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Casa", institutionId: "inst-1", sharedWithFamily: true }),
    ));
  });
});

describe("Visão familiar — Orçamentos", () => {
  it("junta orçamentos da mesma categoria em um card somente leitura e envia a flag ao criar", async () => {
    vi.mocked(useBudgets).mockReturnValue(q([
      { id: "b1", userId: "me", categoryId: "c1", category: "Mercado", monthlyLimit: 300 },
      // Categoria personalizada do outro membro: id diferente, mesmo nome — um card só.
      { id: "b2", userId: "partner", categoryId: "c1-partner", category: "Mercado", monthlyLimit: 200 },
      { id: "b3", userId: "partner", categoryId: "c2", category: "Lazer", monthlyLimit: 100 },
    ]));
    vi.mocked(useBudgetSpending).mockReturnValue(q({ Mercado: 100 }));
    const upsert = m();
    vi.mocked(useUpsertBudget).mockReturnValue(upsert);
    vi.mocked(useDeleteBudget).mockReturnValue(m());

    render(<MemoryRouter><Budgets /></MemoryRouter>);

    expect(screen.getAllByText("Mercado")).toHaveLength(1);
    expect(screen.getByText("Família")).toBeInTheDocument();
    expect(screen.getByText("Parceira")).toBeInTheDocument();
    expect(document.body.textContent).toContain("500");
  });

  it("permite editar a flag de um orçamento próprio", async () => {
    vi.mocked(useDataScope).mockReturnValue({ ...familyScope, scope: "self", isReadOnly: () => false } as never);
    vi.mocked(useBudgets).mockReturnValue(q([
      { id: "b1", userId: "me", categoryId: "c1", category: "Mercado", monthlyLimit: 300, sharedWithFamily: true },
    ]));
    vi.mocked(useBudgetSpending).mockReturnValue(q({}));
    const upsert = m();
    vi.mocked(useUpsertBudget).mockReturnValue(upsert);
    vi.mocked(useDeleteBudget).mockReturnValue(m());

    const { container } = render(<MemoryRouter><Budgets /></MemoryRouter>);
    const editButton = container.querySelector(".lucide-pencil")?.closest("button") as HTMLElement;
    fireEvent.click(editButton);
    fireEvent.click(screen.getByRole("switch", { name: /Compartilhar com a família/ }));
    fireEvent.click(container.querySelector(".lucide-check")?.closest("button") as HTMLElement);

    await waitFor(() => expect(vi.mocked(useUpsertBudget).mock.results[0].value.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ categoryId: "c1", sharedWithFamily: false }),
    ));
  });
});

describe("Visão familiar — Transações", () => {
  it("marca transações de outro membro e não abre a edição delas", () => {
    vi.mocked(useTransactions).mockReturnValue(q({
      data: [
        { id: "t1", userId: "me", description: "Padaria", amount: 10, type: "expense", category: "Mercado", transactionDate: "2026-09-01", status: "confirmed" },
        { id: "t2", userId: "partner", description: "Luz da casa", amount: 200, type: "expense", category: "Casa", transactionDate: "2026-09-02", status: "confirmed" },
      ],
      meta: { page: 1, limit: 20, total: 2 },
    }));
    vi.mocked(useTransactionsSummary).mockReturnValue(q({ totalExpenses: 210, totalIncome: 0, balance: -210, categoryBreakdown: [] }));
    vi.mocked(useCreateTransaction).mockReturnValue(m());
    vi.mocked(useCreateTransfer).mockReturnValue(m());
    vi.mocked(useUpdateTransaction).mockReturnValue(m());
    vi.mocked(useDeleteTransaction).mockReturnValue(m());
    vi.mocked(useExportTransactions).mockReturnValue(m());
    vi.mocked(useAccounts).mockReturnValue(q([account({}), account({ id: "a2", userId: "partner", name: "Conta da casa" })]));
    vi.mocked(useOwnAccounts).mockReturnValue(q([account({})]));

    render(<MemoryRouter><Transactions /></MemoryRouter>);

    expect(screen.getByText("Parceira")).toBeInTheDocument();
    const partnerRow = screen.getByText("Luz da casa").closest("tr") as HTMLElement;
    const ownRow = screen.getByText("Padaria").closest("tr") as HTMLElement;
    expect(partnerRow.querySelectorAll("button")).toHaveLength(0);
    expect(ownRow.querySelectorAll("button").length).toBeGreaterThan(0);

    fireEvent.click(partnerRow);
    expect(screen.queryByText("Editar Transação")).not.toBeInTheDocument();

    fireEvent.click(ownRow);
    expect(screen.getByText("Editar Transação")).toBeInTheDocument();
  });
});
