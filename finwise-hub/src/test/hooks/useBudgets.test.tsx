import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useBudgets, useUpsertBudget, useDeleteBudget, useBudgetSpending } from "@/hooks/useBudgets";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth");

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

describe("useBudgets", () => {
  it("fetches budgets when user exists", async () => {
    const raw = [{ id: "b1", categoryId: "cat-1", category: "Alimentação", monthlyLimit: 500 }];
    vi.mocked(api.get).mockResolvedValue(raw);

    const { result } = renderHook(() => useBudgets(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([
      { id: "b1", categoryId: "cat-1", category: "Alimentação", monthlyLimit: 500 },
    ]);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/budgets");
  });

  it("com mês e ano, pede os orçamentos vigentes naquele mês (o limite que valia na época)", async () => {
    vi.mocked(api.get).mockResolvedValue([]);

    const { result } = renderHook(() => useBudgets(10, 2026), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/budgets?month=10&year=2026");
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useBudgets(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });
});

describe("useUpsertBudget", () => {
  it("calls api.post with budget data", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "b-new" });

    const { result } = renderHook(() => useUpsertBudget(), { wrapper: createWrapper() });
    result.current.mutate({ categoryId: "cat-transporte", monthlyLimit: 300 });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/budgets/upsert", {
      categoryId: "cat-transporte",
      monthlyLimit: 300,
    });
  });
});

describe("useDeleteBudget", () => {
  it("calls api.delete with budget id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});

    const { result } = renderHook(() => useDeleteBudget(), { wrapper: createWrapper() });
    result.current.mutate("b1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/budgets/b1");
  });
});

describe("orçamentos invalidam o que depende deles (PLAN-04)", () => {
  const expected = ["budgets", "dashboard", "budget-variance", "budget-spending", "analytics-overview"];
  const keysOf = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map(([f]) => (f as { queryKey: unknown[] }).queryKey[0]);

  it("salvar atualiza variação, gasto e Análise", async () => {
    vi.mocked(api.post).mockResolvedValue({});
    const { result } = renderHook(() => ({ upsert: useUpsertBudget(), qc: useQueryClient() }), { wrapper: createWrapper() });
    const spy = vi.spyOn(result.current.qc, "invalidateQueries");

    result.current.upsert.mutate({ categoryId: "c1", monthlyLimit: 100 } as never);
    await waitFor(() => expect(result.current.upsert.isSuccess).toBe(true));

    expect(keysOf(spy)).toEqual(expect.arrayContaining(expected));
  });

  it("excluir atualiza variação, gasto e Análise", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    const { result } = renderHook(() => ({ del: useDeleteBudget(), qc: useQueryClient() }), { wrapper: createWrapper() });
    const spy = vi.spyOn(result.current.qc, "invalidateQueries");

    result.current.del.mutate("b1");
    await waitFor(() => expect(result.current.del.isSuccess).toBe(true));

    expect(keysOf(spy)).toEqual(expect.arrayContaining(expected));
  });
});

describe("useBudgetSpending", () => {
  it("fetches budget spending for given month and year", async () => {
    const spending = { Alimentação: 350, Transporte: 120 };
    vi.mocked(api.get).mockResolvedValue(spending);

    const { result } = renderHook(() => useBudgetSpending(4, 2026), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      "/analytics/budget-spending?month=4&year=2026"
    );
  });

  it("uses current month and year as defaults when not provided", async () => {
    vi.mocked(api.get).mockResolvedValue({});
    const now = new Date();
    const expectedMonth = now.getMonth() + 1;
    const expectedYear = now.getFullYear();

    renderHook(() => useBudgetSpending(), { wrapper: createWrapper() });

    await waitFor(() => expect(vi.mocked(api.get)).toHaveBeenCalled());
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      `/analytics/budget-spending?month=${expectedMonth}&year=${expectedYear}`
    );
  });
});

// Antes, `.catch(() => [])` e `.catch(() => ({}))` escondiam a falha: a tela mostrava
// "Nenhum orçamento definido" e "R$ 0 gasto" como se fosse a verdade.
describe("orçamentos — erro não vira dado vazio", () => {
  it("useBudgets propaga a falha da listagem", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("fora do ar"));

    const { result } = renderHook(() => useBudgets(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it("useBudgetSpending propaga a falha do gasto por categoria", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("fora do ar"));

    const { result } = renderHook(() => useBudgetSpending(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
