import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useTransactions,
  useTransactionsSummary,
  useAnalyticsTransactions,
  useCreateTransaction,
  useCreateTransfer,
  useUpdateTransaction,
  useDeleteTransaction,
  useBulkCreateTransactions,
  useBatchTransactions,
  useImportedFiles,
  useDeleteImportedFile,
  useApplyCategoryToSimilar,
  useExportTransactions,
  needsReview,
  type BulkTransactionInput,
  type Transaction,
} from "@/hooks/useTransactions";

// Os testes mandam só os campos que importam para o caso; o resto do tipo não muda o comportamento do hook.
const newTransaction = (fields: Partial<Transaction>) => fields as Omit<Transaction, "id">;
const bulkRow = (fields: Partial<BulkTransactionInput>) => fields as BulkTransactionInput;
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    download: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth");
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockUser = { id: "user-1", email: "test@test.com" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  });
});

describe("useTransactions", () => {
  it("expõe nome e tipo da conta para diferenciar contas do mesmo banco", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: [{ id: "1", description: "Pix", amount: 10, category: "Outros", account: { id: "a1", name: "Banco Bradesco", type: "savings" } }],
      meta: { page: 1, limit: 20, total: 1 },
    });

    const { result } = renderHook(() => useTransactions("4", "2026"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.data[0]).toMatchObject({ account: "Banco Bradesco", accountType: "savings" });
  });

  it("fetches transactions for given month/year when user exists", async () => {
    const txList = [{ id: "1", description: "Test", amount: 100 }];
    const response = {
      data: txList,
      meta: { page: 1, limit: 20, total: 1 },
    };
    vi.mocked(api.get).mockResolvedValue(response);

    const { result } = renderHook(() => useTransactions("4", "2026"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(response);
    expect(result.current.data?.data).toEqual(txList);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      "/transactions?month=4&year=2026&page=1&limit=20"
    );
  });

  it.each([
    ["reference", ""],
    ["purchase", "&view=purchase"],
    ["invoice", "&view=invoice"],
  ] as const)("a visão %s vai para a lista e o resumo como '%s'", async (view, param) => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });
    renderHook(() => useTransactions("11", "2026", 1, 20, undefined, undefined, undefined, undefined, "card-1", false, view), { wrapper: createWrapper() });
    renderHook(() => useTransactionsSummary("11", "2026", undefined, undefined, undefined, undefined, "card-1", view), { wrapper: createWrapper() });

    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(api.get).toHaveBeenCalledWith(`/transactions?month=11&year=2026&page=1&limit=20&account_id=card-1${param}`);
    expect(api.get).toHaveBeenCalledWith(`/transactions/summary?month=11&year=2026&account_id=card-1${param}`);
  });

  it("pede o mês pela fatura (view=invoice) só quando a visão por fatura é escolhida", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });

    const { result } = renderHook(
      () => useTransactions("10", "2026", 1, 20, undefined, undefined, undefined, undefined, "card-1", false, "invoice"),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      "/transactions?month=10&year=2026&page=1&limit=20&account_id=card-1&view=invoice"
    );
  });

  it("pede um período de vários meses com end_month e end_year", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });

    const { result } = renderHook(
      () => useTransactions("1", "2026", 1, 20, undefined, undefined, undefined, undefined, undefined, false, "reference", "3", "2026"),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/transactions?month=1&year=2026&end_month=3&end_year=2026&page=1&limit=20");
  });

  it("pede a ordenação escolhida (sort + order) e, na padrão, não manda nada", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });
    const pass = (sort?: { field: string; direction: string }) =>
      renderHook(
        () => useTransactions("4", "2026", 1, 20, undefined, undefined, undefined, undefined, undefined, false, "reference", undefined, undefined, sort as never),
        { wrapper: createWrapper() },
      );

    const custom = pass({ field: "amount", direction: "asc" });
    await waitFor(() => expect(custom.result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenLastCalledWith("/transactions?month=4&year=2026&page=1&limit=20&sort=amount&order=asc");

    vi.mocked(api.get).mockClear();
    const standard = pass({ field: "date", direction: "desc" });
    await waitFor(() => expect(standard.result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenLastCalledWith("/transactions?month=4&year=2026&page=1&limit=20");
  });

  it("trocar a ordenação busca de novo (ela faz parte da chave da consulta)", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });
    const wrapper = createWrapper();
    const withSort = (direction: string) => () =>
      useTransactions("4", "2026", 1, 20, undefined, undefined, undefined, undefined, undefined, false, "reference", undefined, undefined, { field: "amount", direction } as never);

    const first = renderHook(withSort("asc"), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    const second = renderHook(withSort("desc"), { wrapper });
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));

    expect(vi.mocked(api.get)).toHaveBeenCalledTimes(2);
  });

  it("trocar só o fim do período busca de novo (o fim faz parte da chave da consulta)", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });
    const wrapper = createWrapper();
    const args = (endMonth: string) =>
      () => useTransactions("1", "2026", 1, 20, undefined, undefined, undefined, undefined, undefined, false, "reference", endMonth, "2026");

    const first = renderHook(args("3"), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    const second = renderHook(args("4"), { wrapper });
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));

    expect(vi.mocked(api.get)).toHaveBeenCalledTimes(2);
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useTransactions("4", "2026"), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });
});

describe("useTransactions — fora dos totais", () => {
  it("pede include_excluded=false quando as fora dos totais ficam escondidas", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });

    const { result } = renderHook(
      () => useTransactions("4", "2026", 1, 20, undefined, undefined, undefined, undefined, undefined, false, "reference", undefined, undefined, undefined, false),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      "/transactions?month=4&year=2026&page=1&limit=20&include_excluded=false",
    );
  });
});

describe("useExportTransactions", () => {
  it("baixa /transactions/export com os mesmos filtros da lista e devolve o arquivo", async () => {
    const blob = new Blob(["a;b"]);
    vi.mocked(api.download).mockResolvedValue({ blob, filename: "extrato.csv", truncated: false });
    const { result } = renderHook(() => useExportTransactions(), { wrapper: createWrapper() });

    const file = await result.current.mutateAsync({
      month: "5", year: "2026", category: "cat-1", type: "expense", search: "mercado",
      subCategory: "sub-1", accountId: "acc-1", onlyNeedsReview: true, includeExcluded: false,
    });

    expect(api.download).toHaveBeenCalledWith(
      "/transactions/export?month=5&year=2026&category_id=cat-1&type=expense&search=mercado&sub_category_id=sub-1&account_id=acc-1&needs_review=true&include_excluded=false",
    );
    expect(file).toEqual({ blob, filename: "extrato.csv", truncated: false });
  });

  it("exporta pela fatura quando a visão por fatura está ativa", async () => {
    vi.mocked(api.download).mockResolvedValue({ blob: new Blob([]), filename: "f.csv", truncated: false });
    const { result } = renderHook(() => useExportTransactions(), { wrapper: createWrapper() });

    await result.current.mutateAsync({ month: "10", year: "2026", accountId: "card-1", view: "invoice" });

    expect(api.download).toHaveBeenCalledWith("/transactions/export?month=10&year=2026&account_id=card-1&view=invoice");
  });

  it("exporta na ordem escolhida", async () => {
    vi.mocked(api.download).mockResolvedValue({ blob: new Blob([]), filename: "f.csv", truncated: false });
    const { result } = renderHook(() => useExportTransactions(), { wrapper: createWrapper() });

    await result.current.mutateAsync({ month: "4", year: "2026", sort: { field: "description", direction: "desc" } });

    expect(api.download).toHaveBeenCalledWith("/transactions/export?month=4&year=2026&sort=description&order=desc");
  });

  it("exporta o período de vários meses", async () => {
    vi.mocked(api.download).mockResolvedValue({ blob: new Blob([]), filename: "f.csv", truncated: false });
    const { result } = renderHook(() => useExportTransactions(), { wrapper: createWrapper() });

    await result.current.mutateAsync({ month: "1", year: "2026", endMonth: "3", endYear: "2026" });

    expect(api.download).toHaveBeenCalledWith("/transactions/export?month=1&year=2026&end_month=3&end_year=2026");
  });

  it("omite filtros 'all'/vazios e usa um nome padrão quando o servidor não informa", async () => {
    vi.mocked(api.download).mockResolvedValue({ blob: new Blob([]), filename: null, truncated: false });
    const { result } = renderHook(() => useExportTransactions(), { wrapper: createWrapper() });

    const file = await result.current.mutateAsync({
      month: "all", year: "all", category: "all", type: "all", subCategory: "all", accountId: "all",
    });

    expect(api.download).toHaveBeenCalledWith("/transactions/export?");
    expect(file.filename).toBe("finwise-transacoes.csv");
  });

  it("propaga o erro do download", async () => {
    vi.mocked(api.download).mockRejectedValue(new Error("falhou"));
    const { result } = renderHook(() => useExportTransactions(), { wrapper: createWrapper() });

    await expect(result.current.mutateAsync({ month: "5", year: "2026" })).rejects.toThrow("falhou");
  });
});

describe("useTransactionsSummary", () => {
  it("na visão por fatura envia view=invoice e expõe o total da fatura", async () => {
    const response = { totalExpenses: 15747.71, totalIncome: 5454.1, balance: -10293.61, categoryBreakdown: [], invoiceTotal: 10293.61 };
    vi.mocked(api.get).mockResolvedValue(response);

    const { result } = renderHook(
      () => useTransactionsSummary("10", "2026", undefined, undefined, undefined, undefined, "card-1", "invoice"),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.invoiceTotal).toBe(10293.61);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      "/transactions/summary?month=10&year=2026&account_id=card-1&view=invoice"
    );
  });

  it("resume o período de vários meses com end_month e end_year", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] });

    const { result } = renderHook(
      () => useTransactionsSummary("1", "2026", undefined, undefined, undefined, undefined, undefined, "reference", "3", "2026"),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/transactions/summary?month=1&year=2026&end_month=3&end_year=2026");
  });

  it("com a fila A revisar ligada pede needs_review=true e guarda a escolha na query key", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] });

    const { result } = renderHook(
      () => useTransactionsSummary("1", "2026", undefined, undefined, "GRPQA", undefined, undefined, "reference", undefined, undefined, true),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/transactions/summary?month=1&year=2026&search=GRPQA&needs_review=true");
  });

  it("fetches summary with applied filters", async () => {
    const response = {
      totalExpenses: 250,
      totalIncome: 1000,
      balance: 750,
      categoryBreakdown: [{ name: "Mercado", total: 250 }],
    };
    vi.mocked(api.get).mockResolvedValue(response);

    const { result } = renderHook(
      () => useTransactionsSummary("4", "2026", "cat-1", "expense", "merc", "sub-1", "acc-1"),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(response);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      "/transactions/summary?month=4&year=2026&category_id=cat-1&type=expense&search=merc&sub_category_id=sub-1&account_id=acc-1"
    );
  });
  it("esconde as fora dos totais quando recebe includeExcluded=false", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] });

    const { result } = renderHook(
      () => useTransactionsSummary("1", "2026", undefined, undefined, undefined, undefined, undefined, "reference", undefined, undefined, false, false),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      "/transactions/summary?month=1&year=2026&include_excluded=false",
    );
  });
})

describe("useAnalyticsTransactions", () => {
  it("returns analytics transactions data", async () => {
    const response = {
      data: [{ id: "t1", description: "Mercado" }],
    };
    vi.mocked(api.get).mockResolvedValue(response);

    const { result } = renderHook(() => useAnalyticsTransactions(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(response.data);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/transactions/analytics");
  });
});

describe("useCreateTransaction", () => {
  it("calls api.post with transaction data", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "new-1" });

    const { result } = renderHook(() => useCreateTransaction(), { wrapper: createWrapper() });
    result.current.mutate(newTransaction({ description: "New", amount: 50, type: "expense" }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/transactions", expect.objectContaining({ amount: 50 }));
  });
});

describe("useCreateTransfer", () => {
  const input = { fromAccountId: "a1", toAccountId: "a2", amount: 400, date: "2026-11-10" };

  it("chama POST /transactions/transfers com os dados da transferência", async () => {
    vi.mocked(api.post).mockResolvedValue({ transferGroupId: "g1" });

    const { result } = renderHook(() => useCreateTransfer(), { wrapper: createWrapper() });
    result.current.mutate(input);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/transactions/transfers", input);
  });

  it("atualiza transações, resumo, painel e os saldos das contas", async () => {
    vi.mocked(api.post).mockResolvedValue({ transferGroupId: "g1" });
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useCreateTransfer(), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    });
    result.current.mutate(input);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(["transactions", "transactions-summary", "dashboard", "accounts", "accounts-summary"]));
  });

  it("propaga o erro quando a API recusa", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Escolha duas contas diferentes."));

    const { result } = renderHook(() => useCreateTransfer(), { wrapper: createWrapper() });
    result.current.mutate(input);

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useUpdateTransaction", () => {
  it("calls api.put with id and updates", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "1", description: "Updated" });

    const { result } = renderHook(() => useUpdateTransaction(), { wrapper: createWrapper() });
    result.current.mutate({ id: "1", description: "Updated" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/transactions/1", { description: "Updated" });
  });
});

describe("useUpdateTransaction e useDeleteTransaction atualizam as sugestões de transferência", () => {
  async function clientWithSpy() {
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const keys = () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0]);
    return { wrapper, keys };
  }

  it("update invalida as parcelas a vencer (o mês da fatura pode ter mudado)", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "1" });
    const { wrapper, keys } = await clientWithSpy();

    const { result } = renderHook(() => useUpdateTransaction(), { wrapper });
    result.current.mutate({ id: "1", billingMonth: "2026-11" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(keys()).toContain("open-finance");
  });

  it("update invalida transfer-suggestions", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "1" });
    const { wrapper, keys } = await clientWithSpy();
    const { result } = renderHook(() => useUpdateTransaction(), { wrapper });
    result.current.mutate({ id: "1", excludedFromTotals: false });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(keys()).toContain("transfer-suggestions");
  });

  it("delete invalida transfer-suggestions", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { wrapper, keys } = await clientWithSpy();
    const { result } = renderHook(() => useDeleteTransaction(), { wrapper });
    result.current.mutate("1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(keys()).toContain("transfer-suggestions");
  });

  it("delete invalida as metas, porque excluir a ponta de um aporte desfaz o aporte (PLAN-04)", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { wrapper, keys } = await clientWithSpy();
    const { result } = renderHook(() => useDeleteTransaction(), { wrapper });
    result.current.mutate("1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(keys()).toEqual(expect.arrayContaining(["goals", "goals-summary"]));
  });

  it("importar em lote invalida transfer-suggestions e os saldos das contas (o servidor roda a detecção)", async () => {
    vi.mocked(api.post).mockResolvedValue({ count: 1 });
    const { wrapper, keys } = await clientWithSpy();
    const { result } = renderHook(() => useBulkCreateTransactions(), { wrapper });
    result.current.mutate({ transactions: [] });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    for (const key of ["transfer-suggestions", "transactions", "transactions-summary", "accounts", "accounts-summary"]) {
      expect(keys()).toContain(key);
    }
  });
});

// Análise e orçamentos leem os mesmos lançamentos: sem invalidar, a tela aberta fica com o número antigo
// (ex.: "Nenhuma receita neste mês" logo depois de lançar uma receita pelo botão do cabeçalho).
describe("mutações de lançamento atualizam Análise e orçamentos", () => {
  const ANALYSIS_KEYS = ["analytics-overview", "financial-rule", "budget-variance", "budget-spending", "budgets"];

  async function clientWithSpy() {
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const keys = () => invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0]);
    return { wrapper, keys };
  }

  const cases: [string, () => unknown, (r: any) => void][] = [
    ["criar", () => vi.mocked(api.post).mockResolvedValue({ id: "1" }), (r) => r.mutate({ description: "x" })],
    ["editar", () => vi.mocked(api.put).mockResolvedValue({ id: "1" }), (r) => r.mutate({ id: "1", amount: 5 })],
    ["excluir", () => vi.mocked(api.delete).mockResolvedValue({}), (r) => r.mutate("1")],
    ["importar em lote", () => vi.mocked(api.post).mockResolvedValue({}), (r) => r.mutate({ transactions: [] })],
    ["aplicar categoria às parecidas", () => vi.mocked(api.post).mockResolvedValue({ updated: 1 }), (r) => r.mutate("1")],
    ["transferir", () => vi.mocked(api.post).mockResolvedValue({}), (r) => r.mutate({ fromAccountId: "a", toAccountId: "b", amount: 1, date: "2026-11-01" })],
    ["excluir arquivo importado", () => vi.mocked(api.delete).mockResolvedValue({}), (r) => r.mutate("f1")],
  ];
  const hooks = [useCreateTransaction, useUpdateTransaction, useDeleteTransaction, useBulkCreateTransactions, useApplyCategoryToSimilar, useCreateTransfer, useDeleteImportedFile];

  it.each(cases.map((c, i) => [c[0], i] as const))("%s invalida as consultas da Análise e dos orçamentos", async (_nome, i) => {
    cases[i][1]();
    const { wrapper, keys } = await clientWithSpy();
    const { result } = renderHook(() => hooks[i](), { wrapper });
    cases[i][2](result.current);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    for (const key of ANALYSIS_KEYS) expect(keys()).toContain(key);
  });

  // TX-07: o card de saldo (Dashboard) e a tela de contas ficavam velhos depois de lançar/editar/excluir.
  it.each([
    ["criar", 0],
    ["editar", 1],
    ["excluir", 2],
    ["excluir arquivo importado", 6],
  ])("%s também atualiza o saldo das contas", async (_nome, i) => {
    cases[i][1]();
    const { wrapper, keys } = await clientWithSpy();
    const { result } = renderHook(() => hooks[i](), { wrapper });
    cases[i][2](result.current);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    for (const key of ["accounts", "accounts-summary"]) expect(keys()).toContain(key);
  });

  it("excluir também atualiza as metas (excluir a ponta de um aporte desfaz o aporte)", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { wrapper, keys } = await clientWithSpy();
    const { result } = renderHook(() => useDeleteTransaction(), { wrapper });
    result.current.mutate("1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    for (const key of ["goals", "goals-summary"]) expect(keys()).toContain(key);
  });

  it("excluir em lote também atualiza as metas", async () => {
    vi.mocked(api.post).mockResolvedValue({ done: 1, skipped: [] });
    const { wrapper, keys } = await clientWithSpy();
    const { result } = renderHook(() => useBatchTransactions(), { wrapper });
    result.current.mutate({ action: "delete", ids: ["1"] });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    for (const key of ["goals", "goals-summary"]) expect(keys()).toContain(key);
  });

  it("excluir também atualiza os investimentos (a ponta de um aporte desfaz o movimento da posição)", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { wrapper, keys } = await clientWithSpy();
    const { result } = renderHook(() => useDeleteTransaction(), { wrapper });
    result.current.mutate("1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    for (const key of ["investments", "investments-summary", "investment-movements"]) expect(keys()).toContain(key);
  });
});

describe("useBatchTransactions", () => {
  it("manda a ação em lote e devolve o resultado", async () => {
    vi.mocked(api.post).mockResolvedValue({ done: 2, skipped: [] });

    const { result } = renderHook(() => useBatchTransactions(), { wrapper: createWrapper() });
    result.current.mutate({ action: "delete", ids: ["a", "b"] });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/transactions/batch", { action: "delete", ids: ["a", "b"] });
    expect(result.current.data).toEqual({ done: 2, skipped: [] });
  });

  it("atualiza lista, resumo, contas, Análise, orçamentos e investimentos (um lote pode desfazer aporte)", async () => {
    vi.mocked(api.post).mockResolvedValue({ done: 1, skipped: [] });
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;

    const { result } = renderHook(() => useBatchTransactions(), { wrapper });
    result.current.mutate({ action: "categorize", ids: ["a"], categoryId: "c", subCategoryId: "s" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0]);
    for (const key of ["transactions", "transactions-summary", "dashboard", "plan-usage", "accounts", "accounts-summary", "analytics-overview", "financial-rule", "budgets", "investments", "investment-movements", "transfer-suggestions"]) {
      expect(keys).toContain(key);
    }
  });
});

describe("useDeleteTransaction", () => {
  it("calls api.delete with the transaction id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});

    const { result } = renderHook(() => useDeleteTransaction(), { wrapper: createWrapper() });
    result.current.mutate("tx-1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/transactions/tx-1");
  });
});

describe("useBulkCreateTransactions", () => {
  it("calls api.post with transactions array and optional importedFileId", async () => {
    vi.mocked(api.post).mockResolvedValue({ created: 3 });

    const { result } = renderHook(() => useBulkCreateTransactions(), { wrapper: createWrapper() });
    result.current.mutate({ transactions: [bulkRow({ amount: 10 }), bulkRow({ amount: 20 })], importedFileId: "file-1" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/transactions/bulk", {
      transactions: expect.any(Array),
      importedFileId: "file-1",
    });
  });

  it("manda o registro do arquivo (importedFile) junto, para o servidor gravar tudo ou nada, e atualiza o histórico", async () => {
    vi.mocked(api.post).mockResolvedValue({ count: 2, importedFileId: "file-9" });
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;

    const { result } = renderHook(() => useBulkCreateTransactions(), { wrapper });
    result.current.mutate({
      transactions: [{ amount: 10 }, { amount: 20 }] as never,
      importedFile: { fileName: "f.csv", fileType: "csv", bank: "Nubank", totalAmount: 30, referenceMonth: 5, referenceYear: 2026 },
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/transactions/bulk", expect.objectContaining({
      importedFile: expect.objectContaining({ fileName: "f.csv", bank: "Nubank" }),
    }));
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0]);
    expect(keys).toContain("imported-files");
  });
});

describe("useImportedFiles", () => {
  it("fetches imported files when user exists", async () => {
    vi.mocked(api.get).mockResolvedValue([{ id: "f1", name: "file.pdf" }]);

    const { result } = renderHook(() => useImportedFiles(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/imported-files");
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useImportedFiles(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("propagates errors instead of returning empty array", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("Unauthorized"));

    const { result } = renderHook(() => useImportedFiles(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});

describe("useDeleteImportedFile", () => {
  it("calls api.delete with file id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});

    const { result } = renderHook(() => useDeleteImportedFile(), { wrapper: createWrapper() });
    result.current.mutate("file-1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/imported-files/file-1");
  });

  it("shows success toast on delete", async () => {
    vi.mocked(api.delete).mockResolvedValue({});

    const { result } = renderHook(() => useDeleteImportedFile(), { wrapper: createWrapper() });
    result.current.mutate("file-1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith("Importação excluída com sucesso.");
  });

  it("shows error toast when delete fails", async () => {
    vi.mocked(api.delete).mockRejectedValue(new Error("Server error"));

    const { result } = renderHook(() => useDeleteImportedFile(), { wrapper: createWrapper() });
    result.current.mutate("file-1");

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(vi.mocked(toast.error)).toHaveBeenCalledWith(
      "Erro ao excluir importação",
      expect.objectContaining({ description: "Não foi possível excluir. Tente novamente." }),
    );
  });
});

// O card de totais (Total Gasto/Recebido/Saldo) usa uma query separada
// ("transactions-summary"). Sem invalidá-la junto de "transactions", ela fica com o valor
// antigo até o próximo refetch em segundo plano ou até a página recarregar — o usuário cria
// uma transação e o card de totais não muda na hora.
describe("invalidação do resumo (transactions-summary) após mutações", () => {
  it("useCreateTransaction invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] });
    vi.mocked(api.post).mockResolvedValue({ id: "new-1" });

    const wrapper = createWrapper();
    const summary = renderHook(() => useTransactionsSummary("9", "2026"), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const create = renderHook(() => useCreateTransaction(), { wrapper });
    create.result.current.mutate(newTransaction({ description: "Nova", amount: 50, type: "expense" }));
    await waitFor(() => expect(create.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });

  it("useUpdateTransaction invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] });
    vi.mocked(api.put).mockResolvedValue({ id: "1" });

    const wrapper = createWrapper();
    const summary = renderHook(() => useTransactionsSummary("9", "2026"), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const update = renderHook(() => useUpdateTransaction(), { wrapper });
    update.result.current.mutate({ id: "1", amount: 75 });
    await waitFor(() => expect(update.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });

  it("useDeleteTransaction invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalExpenses: 0, totalIncome: 0, balance: 0, categoryBreakdown: [] });
    vi.mocked(api.delete).mockResolvedValue({});

    const wrapper = createWrapper();
    const summary = renderHook(() => useTransactionsSummary("9", "2026"), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const del = renderHook(() => useDeleteTransaction(), { wrapper });
    del.result.current.mutate("1");
    await waitFor(() => expect(del.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });
});

describe("fila A revisar", () => {
  it("useTransactions pede needs_review e inclui o filtro na query key", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });

    const { result } = renderHook(
      () => useTransactions("all", "all", 1, 20, undefined, undefined, undefined, undefined, undefined, true),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/transactions?page=1&limit=20&needs_review=true");
  });

  it("converte a confiança (Decimal em string) para número", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: [{ id: "1", categorySource: "ai", categoryConfidence: "0.6200", category: { id: "c", name: "Outros" } }],
      meta: { page: 1, limit: 20, total: 1 },
    });

    const { result } = renderHook(() => useTransactions("4", "2026"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.data[0]).toMatchObject({ categoryConfidence: 0.62, category: "Outros" });
  });

  it("needsReview: só sugestão da IA abaixo de 0,7", () => {
    expect(needsReview({ categorySource: "ai", categoryConfidence: 0.4 })).toBe(true);
    expect(needsReview({ categorySource: "ai", categoryConfidence: null })).toBe(true);
    expect(needsReview({ categorySource: "ai", categoryConfidence: 0.7 })).toBe(false);
    expect(needsReview({ categorySource: "user", categoryConfidence: 0.1 })).toBe(false);
    expect(needsReview({ categorySource: "rule", categoryConfidence: 1 })).toBe(false);
    expect(needsReview({})).toBe(false);
  });

  it("useUpdateTransaction devolve similarCount do backend", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "1", similarCount: 3 });

    const { result } = renderHook(() => useUpdateTransaction(), { wrapper: createWrapper() });
    result.current.mutate({ id: "1", categoryId: "c" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject({ similarCount: 3 });
  });

  it("useApplyCategoryToSimilar chama o endpoint e invalida transações e resumo", async () => {
    vi.mocked(api.post).mockResolvedValue({ updated: 2 });

    const { result } = renderHook(() => useApplyCategoryToSimilar(), { wrapper: createWrapper() });
    result.current.mutate("tx-9");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/transactions/tx-9/apply-category-to-similar", {});
    expect(result.current.data).toEqual({ updated: 2 });
  });
});
