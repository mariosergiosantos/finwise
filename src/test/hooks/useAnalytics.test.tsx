import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useMonthlyStats,
  useCategoryStats,
  useAIInsights,
  useGenerateAIInsights,
  useFinancialRule,
  useSaaSHunter,
  useBudgetVariance,
} from "@/hooks/useAnalytics";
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

describe("useCategoryStats", () => {
  it("fetches category stats", async () => {
    vi.mocked(api.get).mockResolvedValue({ Alimentação: 500, Transporte: 200 });

    const { result } = renderHook(() => useCategoryStats(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/analytics/categories");
  });

  it("returns empty object when API fails (graceful fallback)", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("Not found"));

    const { result } = renderHook(() => useCategoryStats(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({});
  });
});

describe("useAIInsights", () => {
  it("fetches AI insights", async () => {
    const insights = [{ id: "1", title: "Insight", type: "saving" }];
    vi.mocked(api.get).mockResolvedValue(insights);

    const { result } = renderHook(() => useAIInsights(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(insights);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/analytics/ai-insights");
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
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/analytics/ai-insights/generate", {});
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
