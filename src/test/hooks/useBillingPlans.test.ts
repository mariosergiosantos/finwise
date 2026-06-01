import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useBillingPlans, useUpdateCurrentPlan } from "@/hooks/useBillingPlans";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    put: vi.fn(),
  },
}));

vi.mock("@/hooks/useAuth");
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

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
