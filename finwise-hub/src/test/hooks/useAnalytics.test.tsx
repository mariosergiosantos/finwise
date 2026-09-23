import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useMonthlyStats,
  useAIInsights,
  useGenerateAIInsights,
  useFinancialRule,
  useSaaSHunter,
  useBudgetVariance,
  useAnalyticsOverview,
} from "@/hooks/useAnalytics";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ApiError: actual.ApiError,
    api: {
      get: vi.fn(),
      post: vi.fn(),
    },
  };
});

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

describe("useMonthlyStats", () => {
  it("fetches transaction stats when user exists", async () => {
    const stats = { income: 5000, expenses: 3000 };
    vi.mocked(api.get).mockResolvedValue(stats);

    const { result } = renderHook(() => useMonthlyStats(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(stats);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/transactions/stats");
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    const { result } = renderHook(() => useMonthlyStats(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("useAIInsights", () => {
  it("fetches AI insights", async () => {
    const insights = [{ id: "1", title: "Insight", type: "saving" }];
    vi.mocked(api.get).mockResolvedValue(insights);

    const { result } = renderHook(() => useAIInsights(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(insights);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/ai-insights");
  });

  it("returns empty array when API fails", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("Error"));

    const { result } = renderHook(() => useAIInsights(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);
  });
});

describe("useGenerateAIInsights", () => {
  it("calls POST endpoint to generate insights", async () => {
    vi.mocked(api.post).mockResolvedValue({ generated: 3 });

    const { result } = renderHook(() => useGenerateAIInsights(), { wrapper: createWrapper() });
    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/ai-insights/generate", {});
  });
});

describe("useFinancialRule", () => {
  it("fetches 50/30/20 rule data for given month and year", async () => {
    vi.mocked(api.get).mockResolvedValue({ needs: 50, wants: 30, savings: 20 });

    const { result } = renderHook(() => useFinancialRule(4, 2026), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/analytics/financial-rule?month=4&year=2026");
  });
});

describe("useSaaSHunter", () => {
  it("fetches subscriptions", async () => {
    vi.mocked(api.get).mockResolvedValue([{ name: "Netflix", amount: 55.9 }]);

    const { result } = renderHook(() => useSaaSHunter(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/analytics/subscriptions");
  });
});

describe("useBudgetVariance", () => {
  it("fetches budget variance for given month and year", async () => {
    vi.mocked(api.get).mockResolvedValue([{ category: "Alimentação", budget: 500, actual: 450 }]);

    const { result } = renderHook(() => useBudgetVariance(4, 2026), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/analytics/budget-variance?month=4&year=2026");
  });
});

// Sem `retry: false`, o comportamento padrao do TanStack Query tenta de novo um erro 4xx
// (permanente ate o usuario trocar de plano) como se fosse falha transitoria de rede. Na
// pratica isso trava a query em "paused" por vários segundos — Analysis.tsx nunca chega a
// `isError`, e a tela mostra "sem dados" em vez do convite de upgrade. Este teste usa um
// QueryClient de verdade (não o `createWrapper()` dos demais testes deste arquivo, que já
// desliga retry) para pegar exatamente essa configuração.
describe("useAnalyticsOverview — nao tenta de novo um 402 (feature paga)", () => {
  function realQueryClientWrapper() {
    const queryClient = new QueryClient();
    return function Wrapper({ children }: { children: React.ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    };
  }

  it("se resolve como erro após a primeira falha, sem tentar de novo", async () => {
    vi.mocked(api.get).mockRejectedValue(
      new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "advanced_analytics" }),
    );

    const { result } = renderHook(() => useAnalyticsOverview(9, 2026), { wrapper: realQueryClientWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeInstanceOf(ApiError);
  });
});
