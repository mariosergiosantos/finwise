import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { emptyCashFlow, useDashboardData } from "@/hooks/useDashboard";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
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

describe("useDashboardData", () => {
  it("fetches stats and cash flow data", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.startsWith("/transactions/stats")) {
        return Promise.resolve({ income_cents: 500000, expenses_cents: 300000, balance_cents: 200000 });
      }
      if (path.startsWith("/analytics/summary")) {
        return Promise.resolve([
          { month: "Jan", income: 5000, expenses: 3000 },
          { month: "Feb", income: 6000, expenses: 3500 },
        ]);
      }
      return Promise.resolve([]);
    });

    const { result } = renderHook(() => useDashboardData(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.income).toBe(5000);
    expect(result.current.data?.expenses).toBe(3000);
    expect(result.current.data?.balance).toBe(2000);
    expect(result.current.data?.cashFlow).toHaveLength(2);
  });

  // Antes a falha de /analytics/summary virava "fluxo zerado", e o painel mostrava um gráfico vazio como se fosse verdade.
  it("propaga a falha de /analytics/summary em vez de mostrar um fluxo de caixa zerado", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.startsWith("/transactions/stats")) {
        return Promise.resolve({ income_cents: 100000, expenses_cents: 50000, balance_cents: 50000 });
      }
      return Promise.reject(new Error("fora do ar"));
    });

    const { result } = renderHook(() => useDashboardData(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it("uses default zero cashflow when /analytics/summary has no months", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.startsWith("/transactions/stats")) {
        return Promise.resolve({ income_cents: 100000, expenses_cents: 50000, balance_cents: 50000 });
      }
      return Promise.resolve([]);
    });

    const { result } = renderHook(() => useDashboardData(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.cashFlow).toHaveLength(6);
    expect(result.current.data?.cashFlow[0].income).toBe(0);
    // Mesmos rótulos que o backend usa (mês abreviado em pt-BR), terminando no mês corrente.
    expect(result.current.data?.cashFlow[5].month).toBe(new Date().toLocaleString("pt-BR", { month: "short" }));
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useDashboardData(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("useDashboardData — mês escolhido", () => {
  const stats = (income: number, expenses: number) => ({ income_cents: income, expenses_cents: expenses, balance_cents: income - expenses });

  it("busca os totais do mês, os do mês anterior e o fluxo de caixa que termina no mês", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/transactions/stats?month=3&year=2026") return Promise.resolve(stats(500000, 200000));
      if (path === "/transactions/stats?month=2&year=2026") return Promise.resolve(stats(400000, 250000));
      if (path === "/analytics/summary?month=3&year=2026") return Promise.resolve([{ month: "Mar", income: 5000, expenses: 2000 }]);
      return Promise.reject(new Error(`inesperado: ${path}`));
    });

    const { result } = renderHook(() => useDashboardData({ month: 3, year: 2026 }), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject({
      income: 5000,
      expenses: 2000,
      balance: 3000,
      previous: { income: 4000, expenses: 2500, balance: 1500 },
      cashFlow: [{ month: "Mar", income: 5000, expenses: 2000 }],
    });
  });

  it("janeiro compara com dezembro do ano anterior", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.startsWith("/transactions/stats")) return Promise.resolve(stats(1000, 500));
      return Promise.resolve([]);
    });

    const { result } = renderHook(() => useDashboardData({ month: 1, year: 2027 }), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const paths = vi.mocked(api.get).mock.calls.map(([path]) => path);
    expect(paths).toContain("/transactions/stats?month=12&year=2026");
  });

  it("sem os dados do mês anterior o painel segue de pé, só sem comparação", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/transactions/stats?month=3&year=2026") return Promise.resolve(stats(500000, 200000));
      if (path.startsWith("/analytics/summary")) return Promise.resolve([]);
      return Promise.reject(new Error("fora do ar"));
    });

    const { result } = renderHook(() => useDashboardData({ month: 3, year: 2026 }), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.previous).toBeNull();
    expect(result.current.data?.income).toBe(5000);
  });

  it("o gráfico vazio termina no mês escolhido, não no atual", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.startsWith("/transactions/stats")) return Promise.resolve(stats(0, 0));
      return Promise.resolve([]);
    });

    const { result } = renderHook(() => useDashboardData({ month: 3, year: 2026 }), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const labels = result.current.data?.cashFlow.map((m) => m.month);
    expect(labels).toHaveLength(6);
    expect(labels?.[5]).toBe(new Date(2026, 2, 1).toLocaleString("pt-BR", { month: "short" }));
    expect(labels?.[0]).toBe(new Date(2025, 9, 1).toLocaleString("pt-BR", { month: "short" }));
  });

  it("sem argumento usa o mês atual", async () => {
    vi.mocked(api.get).mockImplementation(() => Promise.resolve(stats(0, 0)));
    const now = new Date();

    const { result } = renderHook(() => useDashboardData(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get).mock.calls.map(([path]) => path)).toContain(
      `/transactions/stats?month=${now.getMonth() + 1}&year=${now.getFullYear()}`,
    );
  });
});

describe("emptyCashFlow", () => {
  it("monta os 6 meses até o mês informado, em pt-BR, inclusive virando o ano", () => {
    const months = emptyCashFlow(new Date(2027, 1, 10)).map((m) => m.month);
    expect(months).toEqual(["set.", "out.", "nov.", "dez.", "jan.", "fev."]);
  });
});
