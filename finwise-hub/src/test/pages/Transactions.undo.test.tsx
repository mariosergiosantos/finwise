import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "@/lib/api";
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
  needsReview,
} from "@/hooks/useTransactions";
import { useAccounts, useOwnAccounts } from "@/hooks/useAccounts";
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
const del = vi.fn();
const create = vi.fn();

const rows = [
  { id: "t1", description: "Supermercado", amount: 250.5, type: "expense" as const, categoryId: "cat-a", subCategoryId: "sub-a", category: "Alimentação", subCategory: "Mercado", accountId: "acc-1", transactionDate: "2026-11-01T00:00:00.000Z", status: "confirmed" as const },
  { id: "tr1", description: "Entre minhas contas", amount: 400, type: "expense" as const, category: undefined, transactionDate: "2026-11-02", status: "confirmed" as const, excludedFromTotals: true, transferGroupId: "g1" },
  { id: "aj1", description: "Ajuste de saldo", amount: 5000, type: "income" as const, category: undefined, transactionDate: "2026-11-04", status: "confirmed" as const, excludedFromTotals: true, exclusionReason: "balance_adjustment" as const },
  { id: "bk1", description: "Do banco", amount: 9, type: "expense" as const, category: "Alimentação", subCategory: null, transactionDate: "2026-11-03", status: "confirmed" as const, source: "open_finance" as const },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false } as never);
  vi.mocked(useTransactions).mockReturnValue(q({ data: rows, meta: { page: 1, limit: 20, total: rows.length } }));
  vi.mocked(useTransactionsSummary).mockReturnValue(q({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] }));
  vi.mocked(useCreateTransaction).mockReturnValue({ mutate: vi.fn(), mutateAsync: create, isPending: false } as never);
  vi.mocked(useCreateTransfer).mockReturnValue(m());
  vi.mocked(useUpdateTransaction).mockReturnValue(m());
  vi.mocked(useDeleteTransaction).mockReturnValue({ mutate: vi.fn(), mutateAsync: del, isPending: false } as never);
  del.mockResolvedValue(undefined);
  create.mockResolvedValue({});
  vi.mocked(useApplyCategoryToSimilar).mockReturnValue(m());
  vi.mocked(useExportTransactions).mockReturnValue(m());
  vi.mocked(needsReview).mockImplementation(realNeedsReview);
  vi.mocked(useAccounts).mockReturnValue(q([]));
  vi.mocked(useDataScope).mockReturnValue(scopeValue() as never);
  vi.mocked(useTransferSuggestions).mockReturnValue(q([]));
});

const renderPage = () => render(<MemoryRouter><Transactions /></MemoryRouter>);


const deleteRow = async (name: string) => {
  const row = screen.getByText(name).closest("tr") as HTMLElement;
  await userEvent.click(within(row).getByRole("button", { name: "Excluir transação" }));
  await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Excluir" }));
};

describe("Transactions — desfazer exclusão", () => {
  it("com estorno vinculado não oferece 'Desfazer' (o vínculo não voltaria) e mostra o selo", async () => {
    vi.mocked(useTransactions).mockReturnValue(q({ data: [{ ...rows[0], offsetAmount: 250.5, accountType: "credit_card" }], meta: { page: 1, limit: 20, total: 1 } }));
    renderPage();
    expect(screen.getByText(/^Estornado/)).toBeInTheDocument();

    await deleteRow("Supermercado");

    await waitFor(() => expect(toastMock).toHaveBeenCalled());
    expect(toastMock.mock.calls[0][0]).not.toHaveProperty("action");
  });

  it("excluir uma transação comum oferece 'Desfazer' no aviso", async () => {
    renderPage();

    await deleteRow("Supermercado");

    await waitFor(() => expect(del).toHaveBeenCalledWith("t1"));
    expect(toastMock).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Transação excluída com sucesso!", action: expect.objectContaining({ label: "Desfazer" }) }),
    );
  });

  it("'Desfazer' lança de novo a mesma transação (descrição, valor, tipo, categoria, data e conta)", async () => {
    renderPage();
    await deleteRow("Supermercado");
    await waitFor(() => expect(toastMock).toHaveBeenCalled());

    const { action } = toastMock.mock.calls.find(([arg]) => arg.action)![0];
    await action.onClick();

    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      description: "Supermercado", amount: 250.5, type: "expense", categoryId: "cat-a", subCategoryId: "sub-a",
      transactionDate: "2026-11-01", accountId: "acc-1", status: "confirmed",
    }));
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Transação restaurada" }));
  });

  it("conta que passou a ser conectada ao banco (409): explica o motivo em vez de pedir para lançar de novo (TX-06)", async () => {
    create.mockRejectedValue(new ApiError("Esta conta é sincronizada com o banco.", 409, { code: "CONNECTED_ACCOUNT_MANUAL_ENTRY" }));
    renderPage();
    await deleteRow("Supermercado");
    await waitFor(() => expect(toastMock).toHaveBeenCalled());

    await toastMock.mock.calls.find(([arg]) => arg.action)![0].action.onClick();

    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({
      title: "Não foi possível restaurar",
      description: "Esta conta é sincronizada com o banco.",
    }));
  });

  it("lançamento numa conta conectada ao banco (conciliação ou manual antigo) não oferece 'Desfazer': o servidor recusaria (TX-06)", async () => {
    vi.mocked(useOwnAccounts).mockReturnValue(q([{ id: "acc-1", name: "Itaú", type: "checking", source: "open_finance" }]));
    renderPage();

    await deleteRow("Supermercado");

    await waitFor(() => expect(del).toHaveBeenCalledWith("t1"));
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Transação excluída com sucesso!" })));
    expect(toastMock).not.toHaveBeenCalledWith(expect.objectContaining({ action: expect.anything() }));
  });

  it("conta manual continua oferecendo 'Desfazer'", async () => {
    vi.mocked(useOwnAccounts).mockReturnValue(q([{ id: "acc-1", name: "Carteira", type: "checking", source: "manual" }]));
    renderPage();

    await deleteRow("Supermercado");

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ action: expect.objectContaining({ label: "Desfazer" }) })),
    );
  });

  it("se não for possível restaurar (ex.: limite do plano), avisa em vez de falhar calado", async () => {
    create.mockRejectedValue(new Error("falhou"));
    renderPage();
    await deleteRow("Supermercado");
    await waitFor(() => expect(toastMock).toHaveBeenCalled());

    await toastMock.mock.calls.find(([arg]) => arg.action)![0].action.onClick();

    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Não foi possível restaurar", variant: "destructive" }));
  });

  it("transferência não oferece 'Desfazer': são duas pontas e o vínculo não volta só com os campos", async () => {
    renderPage();

    await deleteRow("Entre minhas contas");

    await waitFor(() => expect(del).toHaveBeenCalledWith("tr1"));
    const call = toastMock.mock.calls.find(([arg]) => arg.title === "Transação excluída com sucesso!");
    expect(call?.[0].action).toBeUndefined();
  });

  // Restaurar criaria a transação contando nos totais: o que estava fora deles (ajuste de saldo, "fora dos totais") ficaria diferente.
  it("lançamento fora dos totais não oferece 'Desfazer'", async () => {
    renderPage();

    await deleteRow("Ajuste de saldo");

    await waitFor(() => expect(del).toHaveBeenCalledWith("aj1"));
    const call = toastMock.mock.calls.find(([arg]) => arg.title === "Transação excluída com sucesso!");
    expect(call?.[0].action).toBeUndefined();
  });

  it("se a exclusão falha, avisa o erro e não oferece nada para desfazer", async () => {
    del.mockRejectedValue(new Error("x"));
    renderPage();

    await deleteRow("Supermercado");

    await waitFor(() => expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Erro ao excluir transação", variant: "destructive" })));
    expect(toastMock).not.toHaveBeenCalledWith(expect.objectContaining({ action: expect.anything() }));
  });
});
