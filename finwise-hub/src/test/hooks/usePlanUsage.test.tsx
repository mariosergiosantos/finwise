import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { usePlanUsage } from "@/hooks/usePlanUsage";
import { createWrapper } from "../test-utils";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn() } }));
vi.mock("@/hooks/useAuth");

const freeFeatures = [
  { featureKey: "transactions_per_month", limit: 50 },
  { featureKey: "accounts_active", limit: 2 },
];
const usage = { transactionsThisMonth: 42, budgetsActive: 0, accountsActive: 1, goalsActive: 0 };

function asUser(features: Array<{ featureKey: string; limit: number | null }> | undefined) {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: "u1", email: "t@t.com", currentPlan: features ? { features } : undefined },
    loading: false,
  } as never);
}

beforeEach(() => vi.clearAllMocks());

describe("usePlanUsage", () => {
  it("busca /usage e devolve as linhas com uso e limite", async () => {
    asUser(freeFeatures);
    vi.mocked(api.get).mockResolvedValue(usage);

    const { result } = renderHook(() => usePlanUsage(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(api.get).toHaveBeenCalledWith("/usage");
    expect(result.current.rows.map((r) => [r.featureKey, r.used, r.limit, r.status])).toEqual([
      ["transactions_per_month", 42, 50, "near"],
      ["accounts_active", 1, 2, "ok"],
    ]);
  });

  it("plano sem limite numérico nem chega a buscar", () => {
    asUser([{ featureKey: "transactions_per_month", limit: null }]);

    const { result } = renderHook(() => usePlanUsage(), { wrapper: createWrapper() });

    expect(api.get).not.toHaveBeenCalled();
    expect(result.current.rows).toEqual([]);
  });

  it("sem usuário ou sem plano carregado, não busca", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false } as never);
    renderHook(() => usePlanUsage(), { wrapper: createWrapper() });
    asUser(undefined);
    renderHook(() => usePlanUsage(), { wrapper: createWrapper() });

    expect(api.get).not.toHaveBeenCalled();
  });

  it("se o /usage falhar, o medidor simplesmente não aparece", async () => {
    asUser(freeFeatures);
    vi.mocked(api.get).mockRejectedValue(new Error("fora do ar"));

    const { result } = renderHook(() => usePlanUsage(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.rows).toEqual([]);
  });
});
