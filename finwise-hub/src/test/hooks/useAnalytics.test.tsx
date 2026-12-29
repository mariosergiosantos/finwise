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
  useIncomePlan,
  useUpdateIncomePlan,
  useNetWorthHistory,
} from "@/hooks/useAnalytics";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ApiError: actual.ApiError,
    api: {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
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

describe("useIncomePlan", () => {
  it("busca o plano de quem está olhando, sem escopo familiar na URL", async () => {
    vi.mocked(api.get).mockResolvedValue({ essentialPct: 50, lifestylePct: 30, futurePct: 20, preset: "50-30-20", isCustomized: false });

    const { result } = renderHook(() => useIncomePlan(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/analytics/income-plan");
    expect(result.current.data?.preset).toBe("50-30-20");
  });

  it("fica desligado sem usuário", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false } as any);

    const { result } = renderHook(() => useIncomePlan(), { wrapper: createWrapper() });

    expect(result.current.fetchStatus).toBe("idle");
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("não tenta de novo um 402 (feature paga)", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError("Plano superior", 402, null));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 3, retryDelay: 1 } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useIncomePlan(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledTimes(1);
  });
});

describe("useUpdateIncomePlan", () => {
  it("salva com PUT e invalida plano, overview e regra", async () => {
    vi.mocked(api.put).mockResolvedValue({});
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useUpdateIncomePlan(), { wrapper });
    result.current.mutate({ essentialPct: 60, lifestylePct: 20, futurePct: 20, preset: "60-20-20" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/analytics/income-plan", {
      essentialPct: 60, lifestylePct: 20, futurePct: 20, preset: "60-20-20",
    });
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: unknown[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(["income-plan", "analytics-overview", "financial-rule"]));
  });
});

// Um retry que só exclui o 402 e devolve `true` para o resto tenta para sempre: numa queda do
// servidor (500/503/rede) a Análise ficava em skeleton, sem nunca chegar ao estado de erro.
describe("retry das queries de análise — para depois de algumas falhas", () => {
  function retryingWrapper() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
    return function Wrapper({ children }: { children: React.ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    };
  }

  it("useAnalyticsOverview vira erro depois da 1ª tentativa + 3 repetições num 500", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError("Erro interno", 500, null));

    const { result } = renderHook(() => useAnalyticsOverview(9, 2026), { wrapper: retryingWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledTimes(4);
  });

  it("useIncomePlan vira erro depois da 1ª tentativa + 3 repetições num 500", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError("Erro interno", 500, null));

    const { result } = renderHook(() => useIncomePlan(), { wrapper: retryingWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledTimes(4);
  });
});

// Antes, `.catch(() => [])` transformava qualquer falha em "nenhum insight", e a tela não tinha
// como distinguir "ainda não gerou" de "o servidor caiu".
describe("useAIInsights — erro não vira lista vazia", () => {
  it("propaga a falha da listagem", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("fora do ar"));

    const { result } = renderHook(() => useAIInsights(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});

describe("useNetWorthHistory", () => {
  it("busca o histórico na família do resumo de contas, que as mudanças de saldo já invalidam", async () => {
    const history = { months: [] };
    vi.mocked(api.get).mockResolvedValue(history);
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;

    const { result } = renderHook(() => useNetWorthHistory(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toEqual(history);
    expect(api.get).toHaveBeenCalledWith("/analytics/net-worth/history");
    await queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("não consulta sem usuário", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    renderHook(() => useNetWorthHistory(), { wrapper: createWrapper() });
    expect(api.get).not.toHaveBeenCalled();
  });

  it("402 não é repetido", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError("plano", 402, {}));
    const { result } = renderHook(() => useNetWorthHistory(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});
