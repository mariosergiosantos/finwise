import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope } from "@/hooks/useDataScope";
import { useTransferSuggestions, useResolveTransferSuggestion, useDismissTransferSuggestions } from "@/hooks/useTransferSuggestions";

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { get: vi.fn(), post: vi.fn() } };
});
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useDataScope", async () => ({
  ...(await vi.importActual<typeof import("@/hooks/useDataScope")>("@/hooks/useDataScope")),
  useDataScope: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1" } } as never);
  vi.mocked(useDataScope).mockReturnValue({ scope: "self" } as never);
});

describe("useTransferSuggestions", () => {
  it("busca as sugestões no escopo próprio", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [{ id: "s1" }] });
    const { wrapper } = setup();
    const { result } = renderHook(() => useTransferSuggestions(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/transactions/transfer-suggestions");
    expect(result.current.data).toEqual([{ id: "s1" }]);
  });

  it.each(["family", "member-1"])("não busca no escopo %s", async (scope) => {
    vi.mocked(useDataScope).mockReturnValue({ scope } as never);
    const { wrapper } = setup();
    const { result } = renderHook(() => useTransferSuggestions(), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(api.get).not.toHaveBeenCalled();
  });

  it("não busca sem usuário", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null } as never);
    const { wrapper } = setup();
    renderHook(() => useTransferSuggestions(), { wrapper });
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("useResolveTransferSuggestion", () => {
  it.each(["accept", "dismiss"] as const)("chama o endpoint de %s e invalida as famílias afetadas", async (action) => {
    vi.mocked(api.post).mockResolvedValue({ ok: true });
    const { client, wrapper } = setup();
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useResolveTransferSuggestion(), { wrapper });
    await act(async () => { await result.current.mutateAsync({ id: "s1", action }); });
    expect(api.post).toHaveBeenCalledWith(`/transactions/transfer-suggestions/s1/${action}`, {});
    const keys = spy.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey[0]);
    for (const key of ["transfer-suggestions", "transactions", "transactions-summary", "dashboard", "accounts", "accounts-summary", "analytics-overview", "budget-spending", "budgets", "income-plan", "ai-insights", "monthly-stats", "goals", "goals-summary", "financial-rule"]) {
      expect(keys).toContain(key);
    }
  });

  it.each([404, 409])("em %i mostra o aviso e atualiza a lista", async (status) => {
    vi.mocked(api.post).mockRejectedValue(new ApiError("Esta sugestão não pode mais ser aplicada.", status, {}));
    const { client, wrapper } = setup();
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useResolveTransferSuggestion(), { wrapper });
    await act(async () => { await result.current.mutateAsync({ id: "s1", action: "accept" }).catch(() => undefined); });
    expect(toast.error).toHaveBeenCalledWith("Esta sugestão não pode mais ser aplicada.");
    expect(spy).toHaveBeenCalledWith({ queryKey: ["transfer-suggestions"] });
  });

  it("em erro genérico mostra mensagem padrão", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("boom"));
    const { wrapper } = setup();
    const { result } = renderHook(() => useResolveTransferSuggestion(), { wrapper });
    await act(async () => { await result.current.mutateAsync({ id: "s1", action: "dismiss" }).catch(() => undefined); });
    expect(toast.error).toHaveBeenCalledWith("Não foi possível concluir. Tente novamente.");
  });
});

describe("useDismissTransferSuggestions", () => {
  it("envia um dismiss por id, invalida uma vez e não avisa em caso de sucesso", async () => {
    vi.mocked(api.post).mockResolvedValue({ ok: true });
    const { client, wrapper } = setup();
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useDismissTransferSuggestions(), { wrapper });
    await act(async () => { await result.current.mutateAsync(["a", "b", "c"]); });
    expect(api.post).toHaveBeenCalledTimes(3);
    for (const id of ["a", "b", "c"]) expect(api.post).toHaveBeenCalledWith(`/transactions/transfer-suggestions/${id}/dismiss`, {});
    const keys = spy.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey[0]);
    expect(keys.filter((k) => k === "transactions")).toHaveLength(1);
    expect(keys.filter((k) => k === "transfer-suggestions")).toHaveLength(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("avisa uma única vez quando há falhas reais e ainda invalida", async () => {
    vi.mocked(api.post)
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ ok: true })
      .mockRejectedValueOnce(new ApiError("erro", 500, {}));
    const { client, wrapper } = setup();
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useDismissTransferSuggestions(), { wrapper });
    await act(async () => { await result.current.mutateAsync(["a", "b", "c"]); });
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith("2 sugestões não puderam ser dispensadas.");
    expect(spy).toHaveBeenCalledWith({ queryKey: ["transfer-suggestions"] });
  });

  it("usa o singular com uma falha", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("boom"));
    const { wrapper } = setup();
    const { result } = renderHook(() => useDismissTransferSuggestions(), { wrapper });
    await act(async () => { await result.current.mutateAsync(["a"]); });
    expect(toast.error).toHaveBeenCalledWith("1 sugestão não pôde ser dispensada.");
  });

  it("trata 404 como sucesso (já saiu da lista), sem aviso", async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce({ ok: true })
      .mockRejectedValueOnce(new ApiError("Sugestão não encontrada", 404, {}));
    const { client, wrapper } = setup();
    const spy = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useDismissTransferSuggestions(), { wrapper });
    await act(async () => { await result.current.mutateAsync(["a", "b"]); });
    expect(toast.error).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalledWith({ queryKey: ["transfer-suggestions"] });
  });

  it("fica pendente até todas as requisições terminarem", async () => {
    const resolvers: Array<() => void> = [];
    vi.mocked(api.post).mockImplementation(() => new Promise((resolve) => { resolvers.push(() => resolve({ ok: true })); }));
    const { wrapper } = setup();
    const { result } = renderHook(() => useDismissTransferSuggestions(), { wrapper });
    let done: Promise<unknown> = Promise.resolve();
    act(() => { done = result.current.mutateAsync(["a", "b"]); });
    await waitFor(() => expect(resolvers).toHaveLength(2));
    await act(async () => { resolvers[0](); });
    expect(result.current.isPending).toBe(true);
    await act(async () => { resolvers[1](); await done; });
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });
});
