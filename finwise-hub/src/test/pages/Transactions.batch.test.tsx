import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope } from "@/hooks/useDataScope";
import {
  useTransactions,
  useTransactionsSummary,
  useCreateTransaction,
  useCreateTransfer,
  useUpdateTransaction,
  useDeleteTransaction,
  useApplyCategoryToSimilar,
  useExportTransactions,
  useBatchTransactions,
  needsReview,
} from "@/hooks/useTransactions";
import { useAccounts } from "@/hooks/useAccounts";
import { useTransferSuggestions } from "@/hooks/useTransferSuggestions";
import Transactions from "@/pages/Transactions";

vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ rows: [] }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const { needsReview: realNeedsReview } = await vi.importActual<typeof import("@/hooks/useTransactions")>("@/hooks/useTransactions");
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useDataScope", async () => ({
  ...(await vi.importActual<typeof import("@/hooks/useDataScope")>("@/hooks/useDataScope")),
  useDataScope: vi.fn(),
}));
vi.mock("@/hooks/useTransactions");
vi.mock("@/hooks/useTransferSuggestions");
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: vi.fn(() => false) }));
const toastMock = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: toastMock }), toast: toastMock }));
vi.mock("@/hooks/useRecurring", () => ({
  useRecurring: () => ({ data: [], isLoading: false }),
  useCreateRecurring: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSetRecurringActive: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteRecurring: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({ data: [{ id: "cat-a", name: "Alimentação", parentId: null }], isLoading: false }),
}));
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useAccounts: vi.fn(), useOwnAccounts: vi.fn(() => ({ data: [] })) };
});

const scopeValue = (isReadOnly: (userId?: string) => boolean = () => false) =>
  ({ scope: "self", setScope: vi.fn(), members: [], isFamilyAvailable: false, ownerLabel: () => null, isReadOnly, canShare: false });
const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as never;
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }) as never;
const run = vi.fn();

const rows = [
  { id: "t1", description: "Supermercado", amount: 250.5, type: "expense" as const, category: "Alimentação", subCategory: null, transactionDate: "2026-11-01", status: "confirmed" as const },
  { id: "t2", description: "Padaria", amount: 12, type: "expense" as const, category: "Alimentação", subCategory: null, transactionDate: "2026-11-02", status: "confirmed" as const },
  { id: "t3", description: "Salário", amount: 5000, type: "income" as const, category: "Receitas", subCategory: null, transactionDate: "2026-11-05", status: "confirmed" as const },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false } as never);
  vi.mocked(useTransactions).mockReturnValue(q({ data: rows, meta: { page: 1, limit: 20, total: rows.length } }));
  vi.mocked(useTransactionsSummary).mockReturnValue(q({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] }));
  vi.mocked(useCreateTransaction).mockReturnValue(m());
  vi.mocked(useCreateTransfer).mockReturnValue(m());
  vi.mocked(useUpdateTransaction).mockReturnValue(m());
  vi.mocked(useDeleteTransaction).mockReturnValue(m());
  vi.mocked(useApplyCategoryToSimilar).mockReturnValue(m());
  vi.mocked(useExportTransactions).mockReturnValue(m());
  vi.mocked(useBatchTransactions).mockReturnValue({ mutateAsync: run, isPending: false } as never);
  vi.mocked(needsReview).mockImplementation(realNeedsReview);
  vi.mocked(useAccounts).mockReturnValue(q([]));
  vi.mocked(useDataScope).mockReturnValue(scopeValue() as never);
  vi.mocked(useTransferSuggestions).mockReturnValue(q([]));
  run.mockResolvedValue({ done: 2, skipped: [] });
});

const renderPage = () => render(<MemoryRouter><Transactions /></MemoryRouter>);

describe("Transactions — ações em lote", () => {
  it("sem seleção, a barra de lote não aparece", () => {
    renderPage();
    expect(screen.queryByRole("region", { name: "Ações em lote" })).toBeNull();
  });

  it("cada linha tem a sua caixa de seleção; marcar mostra a barra com a contagem", async () => {
    renderPage();

    await userEvent.click(screen.getByRole("checkbox", { name: "Selecionar Supermercado" }));
    expect(screen.getByText("1 selecionada")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: "Selecionar Padaria" }));
    expect(screen.getByText("2 selecionadas")).toBeInTheDocument();
  });

  it("a caixa do cabeçalho seleciona todas as linhas da página e desmarca de novo", async () => {
    renderPage();

    await userEvent.click(screen.getByRole("checkbox", { name: "Selecionar todas desta página" }));
    expect(screen.getByText("3 selecionadas")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: "Selecionar todas desta página" }));
    expect(screen.queryByRole("region", { name: "Ações em lote" })).toBeNull();
  });

  it("excluir as selecionadas manda só os ids marcados e limpa a seleção", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("checkbox", { name: "Selecionar Supermercado" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Selecionar Salário" }));

    await userEvent.click(screen.getByRole("button", { name: "Excluir selecionadas" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(run).toHaveBeenCalledWith({ action: "delete", ids: ["t1", "t3"] }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Ações em lote" })).toBeNull());
  });

  it("'Limpar seleção' desmarca tudo", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("checkbox", { name: "Selecionar Padaria" }));

    await userEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));

    expect(screen.queryByRole("region", { name: "Ações em lote" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Selecionar Padaria" })).not.toBeChecked();
  });

  it("mudar um filtro descarta a seleção (ela só vale para o que está na tela)", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("checkbox", { name: "Selecionar Padaria" }));

    await userEvent.type(screen.getByPlaceholderText("Buscar transações..."), "x");

    expect(screen.queryByRole("region", { name: "Ações em lote" })).toBeNull();
  });

  it("linha de outro membro da família (somente leitura) não tem caixa de seleção", () => {
    vi.mocked(useDataScope).mockReturnValue(scopeValue((userId) => userId === "outro") as never);
    vi.mocked(useTransactions).mockReturnValue(q({
      data: [{ ...rows[0], userId: "outro" }, { ...rows[1], userId: "u1" }],
      meta: { page: 1, limit: 20, total: 2 },
    }));
    renderPage();

    expect(screen.queryByRole("checkbox", { name: "Selecionar Supermercado" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Selecionar Padaria" })).toBeInTheDocument();
  });
});
