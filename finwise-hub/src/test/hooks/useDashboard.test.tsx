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
      if (path === "/transactions/stats") {
        return Promise.resolve({ income_cents: 500000, expenses_cents: 300000, balance_cents: 200000 });
      }
      if (path === "/analytics/summary") {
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

  it("uses default zero cashflow when /analytics/summary fails", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/transactions/stats") {
        return Promise.resolve({ income_cents: 100000, expenses_cents: 50000, balance_cents: 50000 });
      }
      return Promise.reject(new Error("Not found"));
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

describe("emptyCashFlow", () => {
  it("monta os 6 meses até o mês informado, em pt-BR, inclusive virando o ano", () => {
    const months = emptyCashFlow(new Date(2027, 1, 10)).map((m) => m.month);
    expect(months).toEqual(["set.", "out.", "nov.", "dez.", "jan.", "fev."]);
  });
});
