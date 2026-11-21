import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useInvestments,
  useCreateInvestment,
  useUpdateInvestment,
  useDeleteInvestment,
  useInvestmentsSummary,
  useInvestmentMovements,
  useCreateInvestmentMovement,
  useDeleteInvestmentMovement,
} from "@/hooks/useInvestments";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ApiError: actual.ApiError,
    api: {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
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

describe("useInvestments", () => {
  it("fetches investments and returns the paginated response", async () => {
    const investments = [{ id: "i1", name: "Tesouro Direto", amount: 5000 }];
    const response = {
      data: investments,
      meta: { page: 1, limit: 20, total: 1 },
    };
    vi.mocked(api.get).mockResolvedValue(response);

    const { result } = renderHook(() => useInvestments(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(response);
    expect(result.current.data?.data).toEqual(investments);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/investments?page=1&limit=20");
  });

  it("envia os filtros na query, omitindo os vazios", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 2, limit: 10, total: 0 } });

    const { result } = renderHook(
      () =>
        useInvestments(2, 10, {
          search: "tesouro",
          institution: "XP Investimentos",
          type: "fixed_income",
          includeRedeemed: true,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith(
      "/investments?page=2&limit=10&search=tesouro&institution=XP+Investimentos&type=fixed_income&includeRedeemed=true",
    );
  });

  it("nao envia includeRedeemed quando falso nem filtros em branco", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });

    const { result } = renderHook(
      () => useInvestments(1, 20, { search: "", institution: "", type: "", includeRedeemed: false }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/investments?page=1&limit=20");
  });

  it("refaz a busca quando um filtro muda", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0 } });

    const { result, rerender } = renderHook(
      ({ search }: { search: string }) => useInvestments(1, 20, { search }),
      { wrapper: createWrapper(), initialProps: { search: "a" } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender({ search: "b" });

    await waitFor(() =>
      expect(vi.mocked(api.get)).toHaveBeenLastCalledWith("/investments?page=1&limit=20&search=b"),
    );
  });

  it("não consulta o resumo quando o chamador o desliga (enabled: false)", () => {
    const { result } = renderHook(() => useInvestmentsSummary({ enabled: false }), { wrapper: createWrapper() });

    expect(result.current.fetchStatus).toBe("idle");
    expect(vi.mocked(api.get)).not.toHaveBeenCalledWith("/investments/summary");
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useInvestments(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("useCreateInvestment", () => {
  it("calls api.post with investment data", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "i-new" });

    const { result } = renderHook(() => useCreateInvestment(), { wrapper: createWrapper() });
    result.current.mutate({ name: "CDB", amount: 1000, type: "Renda Fixa" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/investments", expect.objectContaining({ name: "CDB" }));
  });
});

describe("useUpdateInvestment", () => {
  it("calls api.put with id and updates", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "i1", amount: 6000 });

    const { result } = renderHook(() => useUpdateInvestment(), { wrapper: createWrapper() });
    result.current.mutate({ id: "i1", amount: 6000 });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/investments/i1", { amount: 6000 });
  });
});

describe("useDeleteInvestment", () => {
  it("calls api.delete with investment id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});

    const { result } = renderHook(() => useDeleteInvestment(), { wrapper: createWrapper() });
    result.current.mutate("i1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/investments/i1");
  });
});

describe("useInvestmentsSummary", () => {
  it("fetches summary when user exists", async () => {
    const summary = { totalInvested: 50000, currentValue: 55000 };
    vi.mocked(api.get).mockResolvedValue(summary);

    const { result } = renderHook(() => useInvestmentsSummary(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(summary);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/investments/summary");
  });

  it("envia só os filtros preenchidos ao resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalInvested: 10 });

    const { result } = renderHook(
      () => useInvestmentsSummary({ filters: { search: " cdb ", institution: "XP", type: "" } }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/investments/summary?search=cdb&institution=XP");
  });

  it("não consulta o resumo quando desabilitado", () => {
    vi.mocked(api.get).mockClear();

    renderHook(() => useInvestmentsSummary({ enabled: false, filters: { type: "funds" } }), {
      wrapper: createWrapper(),
    });

    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useInvestmentsSummary(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

// O card "Total Investido/Rendimento" usa a query separada "investments-summary". Sem
// invalidá-la junto de "investments", ele fica com o valor antigo até o próximo refetch em
// segundo plano ou até a página recarregar.
describe("invalidação do resumo (investments-summary) após mutações", () => {
  it("useCreateInvestment invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalInvested: 0, totalCurrentValue: 0 });
    vi.mocked(api.post).mockResolvedValue({ id: "i-new" });

    const wrapper = createWrapper();
    const summary = renderHook(() => useInvestmentsSummary(), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const create = renderHook(() => useCreateInvestment(), { wrapper });
    create.result.current.mutate({ name: "CDB", amount: 1000, type: "Renda Fixa" });
    await waitFor(() => expect(create.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });

  it("useUpdateInvestment invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalInvested: 0, totalCurrentValue: 0 });
    vi.mocked(api.put).mockResolvedValue({ id: "i1" });

    const wrapper = createWrapper();
    const summary = renderHook(() => useInvestmentsSummary(), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const update = renderHook(() => useUpdateInvestment(), { wrapper });
    update.result.current.mutate({ id: "i1", amount: 6000 });
    await waitFor(() => expect(update.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });

  it("useDeleteInvestment invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalInvested: 0, totalCurrentValue: 0 });
    vi.mocked(api.delete).mockResolvedValue({});

    const wrapper = createWrapper();
    const summary = renderHook(() => useInvestmentsSummary(), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const del = renderHook(() => useDeleteInvestment(), { wrapper });
    del.result.current.mutate("i1");
    await waitFor(() => expect(del.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });
});

// QueryClient real (o createWrapper() desliga o retry) para pegar a configuração do hook:
// com o retry padrão, um 402 prende a query em "carregando" e a página nunca mostra o
// convite de upgrade.
function realQueryClientWrapper() {
  const queryClient = new QueryClient();
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe("hooks de investimentos — não tentam de novo um 402 (patrimônio é do plano pago)", () => {
  it.each([
    ["useInvestments", () => useInvestments()],
    ["useInvestmentsSummary", () => useInvestmentsSummary()],
  ])("%s se resolve como erro após a primeira falha", async (_name, useHook) => {
    vi.mocked(api.get).mockRejectedValue(
      new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
    );

    const { result } = renderHook(useHook, { wrapper: realQueryClientWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeInstanceOf(ApiError);
  });
});

describe("movimentos de investimento (aporte, resgate, rendimento)", () => {
  it("useInvestmentMovements busca o histórico da posição e não busca sem id", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [{ id: "m1", kind: "contribution", amount: 100 }] });

    const { result } = renderHook(() => useInvestmentMovements("i1"), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/investments/i1/movements");
    expect(result.current.data).toEqual([{ id: "m1", kind: "contribution", amount: 100 }]);

    vi.mocked(api.get).mockClear();
    const idle = renderHook(() => useInvestmentMovements(null), { wrapper: createWrapper() });
    expect(idle.result.current.fetchStatus).toBe("idle");
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });

  it("useCreateInvestmentMovement envia o movimento para a posição", async () => {
    vi.mocked(api.post).mockResolvedValue({ movement: { id: "m1" } });

    const { result } = renderHook(() => useCreateInvestmentMovement(), { wrapper: createWrapper() });
    result.current.mutate({ investmentId: "i1", kind: "contribution", amount: 200, account_id: "a1", occurred_at: "2026-11-05" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/investments/i1/movements", {
      kind: "contribution",
      amount: 200,
      account_id: "a1",
      occurred_at: "2026-11-05",
    });
  });

  it("useDeleteInvestmentMovement apaga o movimento da posição", async () => {
    vi.mocked(api.delete).mockResolvedValue(undefined);

    const { result } = renderHook(() => useDeleteInvestmentMovement(), { wrapper: createWrapper() });
    result.current.mutate({ investmentId: "i1", movementId: "m1" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/investments/i1/movements/m1");
  });

  it("criar e desfazer atualizam posições, resumo, histórico, contas e transações", async () => {
    vi.mocked(api.post).mockResolvedValue({});
    vi.mocked(api.delete).mockResolvedValue(undefined);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const create = renderHook(() => useCreateInvestmentMovement(), { wrapper });
    create.result.current.mutate({ investmentId: "i1", kind: "yield", amount: 5 });
    await waitFor(() => expect(create.result.current.isSuccess).toBe(true));

    const keys = spy.mock.calls.map((call) => (call[0] as { queryKey: string[] }).queryKey[0]);
    expect(keys).toEqual(
      expect.arrayContaining(["investments", "investments-summary", "investment-movements", "accounts", "accounts-summary", "transactions", "transactions-summary", "analytics-overview", "financial-rule"]),
    );

    spy.mockClear();
    const del = renderHook(() => useDeleteInvestmentMovement(), { wrapper });
    del.result.current.mutate({ investmentId: "i1", movementId: "m1" });
    await waitFor(() => expect(del.result.current.isSuccess).toBe(true));
    expect(spy.mock.calls.map((call) => (call[0] as { queryKey: string[] }).queryKey[0])).toEqual(
      expect.arrayContaining(["investments", "investment-movements", "transactions"]),
    );
  });
});
