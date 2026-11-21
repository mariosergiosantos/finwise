import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useFinancings,
  useCreateFinancing,
  useUpdateFinancing,
  useDeleteFinancing,
  useUpdateFinancingBalance,
  useFinancingsSummary,
} from "@/hooks/useFinancings";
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

describe("useFinancings", () => {
  it("fetches financings and returns the paginated response", async () => {
    const financings = [{ id: "f1", name: "Financiamento Carro", total_amount: 40000 }];
    const response = {
      data: financings,
      meta: { page: 1, limit: 20, total: 1 },
    };
    vi.mocked(api.get).mockResolvedValue(response);

    const { result } = renderHook(() => useFinancings(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(response);
    expect(result.current.data?.data).toEqual(financings);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/financings?page=1&limit=20");
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useFinancings(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("useCreateFinancing", () => {
  it("calls api.post with financing data", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "f-new" });

    const { result } = renderHook(() => useCreateFinancing(), { wrapper: createWrapper() });
    result.current.mutate({ name: "Financiamento Imóvel", total_amount: 300000 });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith(
      "/financings",
      expect.objectContaining({ name: "Financiamento Imóvel" })
    );
  });
});

describe("useUpdateFinancing", () => {
  it("calls api.put with id and updates", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "f1", name: "Updated" });

    const { result } = renderHook(() => useUpdateFinancing(), { wrapper: createWrapper() });
    result.current.mutate({ id: "f1", name: "Updated" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/financings/f1", { name: "Updated" });
  });
});

describe("useDeleteFinancing", () => {
  it("calls api.delete with financing id", async () => {
    vi.mocked(api.delete).mockResolvedValue({});

    const { result } = renderHook(() => useDeleteFinancing(), { wrapper: createWrapper() });
    result.current.mutate("f1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.delete)).toHaveBeenCalledWith("/financings/f1");
  });
});

describe("useUpdateFinancingBalance", () => {
  it("envia o saldo devedor e as parcelas para a rota de saldo", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "f1" });

    const { result } = renderHook(() => useUpdateFinancingBalance(), { wrapper: createWrapper() });
    result.current.mutate({ id: "f1", outstanding_amount: 28500, installments_paid: 7 });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/financings/f1/balance", {
      outstanding_amount: 28500,
      installments_paid: 7,
    });
  });
});

describe("useFinancingsSummary", () => {
  it("fetches summary when user exists", async () => {
    const summary = { totalDebt: 100000, monthlyPayment: 2500 };
    vi.mocked(api.get).mockResolvedValue(summary);

    const { result } = renderHook(() => useFinancingsSummary(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(summary);
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/financings/summary");
  });

  it("is disabled when user is null", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useFinancingsSummary(), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

// O card "Dívida Total/Parcela Mensal" usa a query separada "financings-summary". Sem
// invalidá-la junto de "financings", ele fica com o valor antigo até o próximo refetch em
// segundo plano ou até a página recarregar.
describe("invalidação do resumo (financings-summary) após mutações", () => {
  it("useCreateFinancing invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalDebt: 0, monthlyPayment: 0 });
    vi.mocked(api.post).mockResolvedValue({ id: "f-new" });

    const wrapper = createWrapper();
    const summary = renderHook(() => useFinancingsSummary(), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const create = renderHook(() => useCreateFinancing(), { wrapper });
    create.result.current.mutate({ name: "Financiamento Imóvel", total_amount: 300000 });
    await waitFor(() => expect(create.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });

  it("useUpdateFinancing invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalDebt: 0, monthlyPayment: 0 });
    vi.mocked(api.put).mockResolvedValue({ id: "f1" });

    const wrapper = createWrapper();
    const summary = renderHook(() => useFinancingsSummary(), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const update = renderHook(() => useUpdateFinancing(), { wrapper });
    update.result.current.mutate({ id: "f1", name: "Updated" });
    await waitFor(() => expect(update.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });

  it("useDeleteFinancing invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalDebt: 0, monthlyPayment: 0 });
    vi.mocked(api.delete).mockResolvedValue({});

    const wrapper = createWrapper();
    const summary = renderHook(() => useFinancingsSummary(), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const del = renderHook(() => useDeleteFinancing(), { wrapper });
    del.result.current.mutate("f1");
    await waitFor(() => expect(del.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });

  it("useUpdateFinancingBalance invalida e refaz a busca do resumo", async () => {
    vi.mocked(api.get).mockResolvedValue({ totalDebt: 0, monthlyPayment: 0 });
    vi.mocked(api.post).mockResolvedValue({ id: "f1" });

    const wrapper = createWrapper();
    const summary = renderHook(() => useFinancingsSummary(), { wrapper });
    await waitFor(() => expect(summary.result.current.isSuccess).toBe(true));
    const callsBeforeMutation = vi.mocked(api.get).mock.calls.length;

    const pay = renderHook(() => useUpdateFinancingBalance(), { wrapper });
    pay.result.current.mutate({ id: "f1", outstanding_amount: 10 });
    await waitFor(() => expect(pay.result.current.isSuccess).toBe(true));

    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBeforeMutation));
  });
});

function realQueryClientWrapper() {
  const queryClient = new QueryClient();
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe("hooks de financiamentos — não tentam de novo um 402 (patrimônio é do plano pago)", () => {
  it.each([
    ["useFinancings", () => useFinancings()],
    ["useFinancingsSummary", () => useFinancingsSummary()],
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
