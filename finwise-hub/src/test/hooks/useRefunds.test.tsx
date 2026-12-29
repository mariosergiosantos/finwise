import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useLinkRefund, useRefundCandidates, useUnlinkRefund } from "@/hooks/useRefunds";

vi.mock("@/lib/api", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")),
  api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useAuth");
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const families = () => invalidate.mock.calls.map(([arg]) => arg?.queryKey?.[0]);
  return { client, wrapper, families };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1" } } as never);
});

describe("useRefundCandidates", () => {
  it("busca os originais possíveis, com a busca na URL e o usuário na chave", async () => {
    vi.mocked(api.get).mockResolvedValue({ remaining: 10, candidates: [] });
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useRefundCandidates("t1", "loja & cia"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/transactions/t1/refund-candidates?search=loja%20%26%20cia");
    expect(client.getQueryData(["transactions", "u1", "refund-candidates", "t1", "loja & cia"])).toEqual({ remaining: 10, candidates: [] });
  });

  it("não consulta com a janela fechada nem sem usuário", () => {
    const { wrapper } = setup();
    renderHook(() => useRefundCandidates(null, ""), { wrapper });
    vi.mocked(useAuth).mockReturnValue({ user: null } as never);
    renderHook(() => useRefundCandidates("t1", ""), { wrapper });
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("vincular e desfazer", () => {
  it("vincula e atualiza lista, resumo, análise, orçamento, metas e Dashboard", async () => {
    vi.mocked(api.post).mockResolvedValue(undefined);
    const { wrapper, families } = setup();
    const { result } = renderHook(() => useLinkRefund(), { wrapper });
    await act(() => result.current.mutateAsync({ id: "t1", originalIds: ["a", "b"] }));
    expect(api.post).toHaveBeenCalledWith("/transactions/t1/refund-links", { originalIds: ["a", "b"] });
    expect(families()).toEqual(expect.arrayContaining(["transactions", "transactions-summary", "analytics-overview", "budget-variance", "goals", "monthly-stats", "dashboard"]));
  });

  it("desfaz pelo endpoint do lançamento", async () => {
    vi.mocked(api.delete).mockResolvedValue(undefined);
    const { wrapper } = setup();
    const { result } = renderHook(() => useUnlinkRefund(), { wrapper });
    await act(() => result.current.mutateAsync("t1"));
    expect(api.delete).toHaveBeenCalledWith("/transactions/t1/refund-links");
  });

  it.each([
    [new ApiError("Já foi abatido", 409, {}), "Já foi abatido"],
    [new Error("rede"), "Não foi possível concluir. Tente novamente."],
  ])("erro avisa e recarrega a lista", async (error, message) => {
    vi.mocked(api.post).mockRejectedValue(error);
    const { wrapper, families } = setup();
    const { result } = renderHook(() => useLinkRefund(), { wrapper });
    await act(() => result.current.mutateAsync({ id: "t1", originalIds: ["a"] }).catch(() => undefined));
    expect(toast.error).toHaveBeenCalledWith(message);
    expect(families()).toContain("transactions");
  });
});
