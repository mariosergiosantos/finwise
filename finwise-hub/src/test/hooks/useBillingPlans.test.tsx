import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  useActivateTrial,
  useBillingConfig,
  useBillingPlans,
  useCancelSubscription,
  useCreateCheckout,
  useInvoices,
  useReactivateSubscription,
  useUpdateCurrentPlan,
} from "@/hooks/useBillingPlans";
import { createWrapper } from "@/test/test-utils";

// ApiError fica real: o hook decide pelo status do erro (instanceof), então o mock só troca o `api`.
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: {
    get: vi.fn(),
    put: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth");
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";

const mockRefreshUser = vi.fn();
const mockUser = { id: "user-1", email: "test@test.com" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    refreshUser: mockRefreshUser,
  });
});

describe("useBillingPlans", () => {
  it("chama GET /plans e retorna a lista de planos", async () => {
    const plans = [{ id: "plan-1", name: "Free", type: "FREE", price: 0, description: "", features: [] }];
    vi.mocked(api.get).mockResolvedValue(plans);

    const { result } = renderHook(() => useBillingPlans(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/plans");
    expect(result.current.data).toEqual(plans);
  });
});

describe("useUpdateCurrentPlan", () => {
  it("chama PUT /subscriptions/me/plan com o plano selecionado", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "user-1", email: "test@test.com" });

    const { result } = renderHook(() => useUpdateCurrentPlan(), { wrapper: createWrapper() });
    result.current.mutate({ planType: "FAMILY" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.put)).toHaveBeenCalledWith("/subscriptions/me/plan", { planType: "FAMILY" });
  });

  it("chama refreshUser após sucesso", async () => {
    vi.mocked(api.put).mockResolvedValue({ id: "user-1", email: "test@test.com" });

    const { result } = renderHook(() => useUpdateCurrentPlan(), { wrapper: createWrapper() });
    result.current.mutate({ planType: "PRO" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockRefreshUser).toHaveBeenCalled();
  });

  it("transiciona para estado de erro quando a API falha", async () => {
    vi.mocked(api.put).mockRejectedValue(new Error("Plano não encontrado."));

    const { result } = renderHook(() => useUpdateCurrentPlan(), { wrapper: createWrapper() });
    result.current.mutate({ planType: "PRO" });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it("não lança erro quando refreshUser é undefined", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: mockUser,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    vi.mocked(api.put).mockResolvedValue({ id: "user-1", email: "test@test.com" });

    const { result } = renderHook(() => useUpdateCurrentPlan(), { wrapper: createWrapper() });
    result.current.mutate({ planType: "FREE" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe("useBillingConfig", () => {
  it("chama GET /billing/config e retorna a flag e o provider", async () => {
    vi.mocked(api.get).mockResolvedValue({ paymentsEnabled: true, provider: "stripe" });

    const { result } = renderHook(() => useBillingConfig(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/billing/config");
    expect(result.current.data).toEqual({ paymentsEnabled: true, provider: "stripe" });
  });
});

describe("useCreateCheckout", () => {
  it("chama POST /subscriptions/checkout com o plano e o cupom", async () => {
    vi.mocked(api.post).mockResolvedValue({ checkoutUrl: "https://checkout.test/cs_1" });

    const { result } = renderHook(() => useCreateCheckout(), { wrapper: createWrapper() });
    result.current.mutate({ planType: "PRO", couponCode: "SAVE20" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/subscriptions/checkout", {
      planType: "PRO",
      couponCode: "SAVE20",
    });
    expect(result.current.data).toEqual({ checkoutUrl: "https://checkout.test/cs_1" });
  });

  it("transiciona para estado de erro quando a API rejeita o checkout", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("O plano Gratuito não requer checkout."));

    const { result } = renderHook(() => useCreateCheckout(), { wrapper: createWrapper() });
    result.current.mutate({ planType: "PRO" });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useInvoices", () => {
  it("chama GET /subscriptions/me/invoices quando há usuário autenticado", async () => {
    const invoices = [{ id: "inv-1", provider: "stripe", amount: 29.9, currency: "BRL", status: "PAID", paidAt: null, periodStart: "", periodEnd: "", hostedInvoiceUrl: null }];
    vi.mocked(api.get).mockResolvedValue(invoices);

    const { result } = renderHook(() => useInvoices(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.get)).toHaveBeenCalledWith("/subscriptions/me/invoices");
    expect(result.current.data).toEqual(invoices);
  });

  it("não busca faturas quando não há usuário autenticado", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { result } = renderHook(() => useInvoices(), { wrapper: createWrapper() });

    expect(result.current.fetchStatus).toBe("idle");
    expect(vi.mocked(api.get)).not.toHaveBeenCalled();
  });
});

describe("useCancelSubscription", () => {
  it("chama POST /subscriptions/me/cancel e atualiza o usuário", async () => {
    vi.mocked(api.post).mockResolvedValue({ message: "ok", cancelAtPeriodEnd: true });

    const { result } = renderHook(() => useCancelSubscription(), { wrapper: createWrapper() });
    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/subscriptions/me/cancel", {});
    expect(mockRefreshUser).toHaveBeenCalled();
  });

  it("transiciona para estado de erro quando a API falha", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Assinatura não encontrada."));

    const { result } = renderHook(() => useCancelSubscription(), { wrapper: createWrapper() });
    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useReactivateSubscription", () => {
  it("chama POST /subscriptions/me/reactivate, atualiza o usuário e avisa", async () => {
    vi.mocked(api.post).mockResolvedValue({ message: "ok", cancelAtPeriodEnd: false });

    const { result } = renderHook(() => useReactivateSubscription(), { wrapper: createWrapper() });
    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/subscriptions/me/reactivate", {});
    expect(mockRefreshUser).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Assinatura reativada: ela volta a renovar normalmente.");
  });

  // Mercado Pago cancela de forma irreversível: o servidor responde 409 com a orientação.
  it("mostra a mensagem do servidor quando não dá para reativar", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Este meio de pagamento não permite reativar. Assine de novo na aba Plano."));

    const { result } = renderHook(() => useReactivateSubscription(), { wrapper: createWrapper() });
    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledWith("Este meio de pagamento não permite reativar. Assine de novo na aba Plano.");
    expect(mockRefreshUser).not.toHaveBeenCalled();
  });
});

describe("useActivateTrial", () => {
  it("chama POST /subscriptions/trial com o Pro por padrão, atualiza o usuário e avisa até quando vale", async () => {
    vi.mocked(api.post).mockResolvedValue({ message: "ok", trialEndsAt: "2026-11-21T12:00:00.000Z", daysLeft: 7 });

    const { result } = renderHook(() => useActivateTrial(), { wrapper: createWrapper() });
    result.current.mutate(undefined);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/subscriptions/trial", { planType: "PRO" });
    expect(mockRefreshUser).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Teste grátis ativado!", {
      description: "Tudo liberado até 21/11/2026. Depois disso você volta para o Gratuito, sem cobrança.",
    });
  });

  it("envia o plano Família quando pedido", async () => {
    vi.mocked(api.post).mockResolvedValue({ message: "ok", trialEndsAt: "2026-11-21T12:00:00.000Z", daysLeft: 7 });

    const { result } = renderHook(() => useActivateTrial(), { wrapper: createWrapper() });
    result.current.mutate("FAMILY");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(api.post)).toHaveBeenCalledWith("/subscriptions/trial", { planType: "FAMILY" });
  });

  it("invalida as queries em cache, para as telas pagas saírem do 402", async () => {
    vi.mocked(api.post).mockResolvedValue({ message: "ok", trialEndsAt: "2026-11-21T12:00:00.000Z", daysLeft: 7 });
    const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useActivateTrial(), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    });
    result.current.mutate("PRO");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith();
  });

  it("mostra o motivo da recusa (ex.: teste já usado)", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("O período de trial já foi utilizado."));

    const { result } = renderHook(() => useActivateTrial(), { wrapper: createWrapper() });
    result.current.mutate("PRO");

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledWith("O período de trial já foi utilizado.");
  });
});

describe("useCancelSubscription — erros tratados pela tela", () => {
  it("não mostra o aviso padrão para os status marcados em silentOn", async () => {
    vi.mocked(api.post).mockRejectedValue(new ApiError("Esta assinatura não está vinculada a um gateway de pagamento.", 409, null));

    const { result } = renderHook(() => useCancelSubscription({ silentOn: [409] }), { wrapper: createWrapper() });
    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("continua avisando os demais erros, mesmo com silentOn", async () => {
    vi.mocked(api.post).mockRejectedValue(new ApiError("Gateway fora do ar", 502, null));

    const { result } = renderHook(() => useCancelSubscription({ silentOn: [409] }), { wrapper: createWrapper() });
    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledWith("Gateway fora do ar");
  });

  it("sem silentOn avisa também o 409", async () => {
    vi.mocked(api.post).mockRejectedValue(new ApiError("Não vinculada", 409, null));

    const { result } = renderHook(() => useCancelSubscription(), { wrapper: createWrapper() });
    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledWith("Não vinculada");
  });
});
