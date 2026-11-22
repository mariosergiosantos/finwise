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

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as never;
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }) as never;
const update = vi.fn();

const rows = [
  { id: "t1", description: "Supermercado", amount: 250.5, type: "expense" as const, categoryId: "cat-a", category: "Alimentação", transactionDate: "2026-11-01", date: "2026-11-01", status: "confirmed" as const },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false } as never);
  vi.mocked(useTransactions).mockReturnValue(q({ data: rows, meta: { page: 1, limit: 20, total: rows.length } }));
  vi.mocked(useTransactionsSummary).mockReturnValue(q({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] }));
  vi.mocked(useCreateTransaction).mockReturnValue(m());
  vi.mocked(useCreateTransfer).mockReturnValue(m());
  vi.mocked(useUpdateTransaction).mockReturnValue({ mutate: vi.fn(), mutateAsync: update, isPending: false } as never);
  vi.mocked(useDeleteTransaction).mockReturnValue(m());
  vi.mocked(useApplyCategoryToSimilar).mockReturnValue(m());
  vi.mocked(useExportTransactions).mockReturnValue(m());
  vi.mocked(needsReview).mockImplementation(realNeedsReview);
  vi.mocked(useAccounts).mockReturnValue(q([]));
  vi.mocked(useDataScope).mockReturnValue(
    { scope: "self", setScope: vi.fn(), members: [], isFamilyAvailable: false, ownerLabel: () => null, isReadOnly: () => false, canShare: false } as never,
  );
  vi.mocked(useTransferSuggestions).mockReturnValue(q([]));
});

const saveEdit = async () => {
  render(<MemoryRouter><Transactions /></MemoryRouter>);
  await userEvent.click(screen.getByText("Supermercado"));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Salvar Alterações" }));
};

describe("Transactions — editar com o limite do plano (BIL-04)", () => {
  it("mover para um mês cheio mostra o aviso de limite do plano, não o erro genérico", async () => {
    update.mockRejectedValue(
      new ApiError("Limite", 402, { featureKey: "transactions_per_month", limit: 50, current: 50 }),
    );

    await saveEdit();

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({
        title: "Limite do plano atingido",
        action: expect.objectContaining({ label: "Ver planos" }),
      })),
    );
    expect(toastMock).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Erro ao atualizar transação" }));
  });

  it("409 de conta conectada ao banco mostra a mensagem do servidor (TX-06)", async () => {
    update.mockRejectedValue(
      new ApiError("Esta conta é sincronizada com o banco: os lançamentos vêm do banco.", 409, { code: "CONNECTED_ACCOUNT_MANUAL_ENTRY" }),
    );

    await saveEdit();

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith({
        title: "Esta conta não aceita lançamento manual",
        description: "Esta conta é sincronizada com o banco: os lançamentos vêm do banco.",
        variant: "destructive",
      }),
    );
  });

  it("outro 409 do PUT (ex.: transferência não editável) não vira o aviso de conta conectada", async () => {
    update.mockRejectedValue(new ApiError("Transferencias nao podem ser editadas. Exclua e crie de novo.", 409, { message: "x" }));

    await saveEdit();

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Erro ao atualizar transação", variant: "destructive" })),
    );
    expect(toastMock).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Esta conta não aceita lançamento manual" }));
  });

  it("outros erros continuam com a mensagem genérica", async () => {
    update.mockRejectedValue(new Error("falhou"));

    await saveEdit();

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Erro ao atualizar transação", variant: "destructive" })),
    );
  });
});

describe("Transactions — seletor de conta do drawer de edição (TX-06)", () => {
  it("a conta conectada atual segue escolhível; outra conta conectada vem desabilitada e a manual, habilitada", async () => {
    vi.mocked(useTransactions).mockReturnValue(
      q({ data: [{ ...rows[0], accountId: "acc-atual" }], meta: { page: 1, limit: 20, total: 1 } }),
    );
    vi.mocked(useOwnAccounts).mockReturnValue(q([
      { id: "acc-atual", name: "Itaú", type: "checking", source: "open_finance" },
      { id: "acc-outra", name: "Bradesco", type: "checking", source: "open_finance" },
      { id: "acc-manual", name: "Carteira", type: "checking", source: "manual" },
    ]));
    render(<MemoryRouter><Transactions /></MemoryRouter>);
    await userEvent.click(screen.getByText("Supermercado"));

    const trigger = within(screen.getByRole("dialog")).getAllByRole("combobox").find(c => /Itaú/.test(c.textContent ?? ""))!;
    await userEvent.click(trigger);

    const isDisabled = (option: HTMLElement) => option.getAttribute("aria-disabled") === "true";
    expect(isDisabled(screen.getByRole("option", { name: /Itaú.*sincronizada com o banco/ }))).toBe(false);
    expect(isDisabled(screen.getByRole("option", { name: /Bradesco.*sincronizada com o banco/ }))).toBe(true);
    expect(isDisabled(screen.getByRole("option", { name: /Carteira/ }))).toBe(false);
  });
});
