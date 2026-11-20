import { describe, it, expect, vi, beforeEach } from "vitest";
import { type ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  describeSyncError,
  isConsentRequiredError,
  useRefreshWhenSyncEnds,
  useSyncBank,
  useCardBills,
  useCommitments,
  useConfirmConnection,
  useConnectToken,
  useDisconnectBank,
  useOpenFinanceConnections,
} from "@/hooks/useOpenFinance";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});
vi.mock("@/hooks/useAuth");

const mockUser = { id: "user-1", email: "test@test.com" };
const connection = {
  id: "c-1",
  connectorName: "Nubank",
  status: "active" as const,
  lastErrorCode: null,
  lastSyncedAt: "2026-11-06T10:00:00.000Z",
  consentExpiresAt: null,
  pausedAt: null,
  accountsCount: 2,
  syncing: false,
};

function wrapperWithClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, invalidate, wrapper };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false } as never);
});

describe("useOpenFinanceConnections", () => {
  it("devolve as conexoes e sinaliza a funcionalidade como disponivel", async () => {
    vi.mocked(api.get).mockResolvedValue([connection]);

    const { result } = renderHook(() => useOpenFinanceConnections(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.enabled).toBe(true);
    expect(result.current.connections).toEqual([connection]);
    expect(api.get).toHaveBeenCalledWith("/open-finance/connections");
  });

  it("trata 404 como funcionalidade desligada, sem repetir a chamada", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError("Rota nao encontrada", 404, null));

    const { result } = renderHook(() => useOpenFinanceConnections(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.enabled).toBe(false);
    expect(result.current.connections).toEqual([]);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("nao consulta sem usuario autenticado", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false } as never);

    renderHook(() => useOpenFinanceConnections(), { wrapper: createWrapper() });

    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("mutacoes", () => {
  it("pede o token de conexao nova", async () => {
    vi.mocked(api.post).mockResolvedValue({ connectToken: "t", connectorIds: [612] });

    const { result } = renderHook(() => useConnectToken(), { wrapper: createWrapper() });
    await result.current.mutateAsync(undefined);

    expect(api.post).toHaveBeenCalledWith("/open-finance/connect-token", {});
  });

  it("pede o token para reconectar uma conexao", async () => {
    vi.mocked(api.post).mockResolvedValue({ connectToken: "t", connectorIds: [], itemId: "i-1" });

    const { result } = renderHook(() => useConnectToken(), { wrapper: createWrapper() });
    await result.current.mutateAsync("c-1");

    expect(api.post).toHaveBeenCalledWith("/open-finance/connect-token", { connectionId: "c-1" });
  });

  it("confirma o item criado no widget", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "c-1" });

    const { result } = renderHook(() => useConfirmConnection(), { wrapper: createWrapper() });
    await result.current.mutateAsync("item-1");

    expect(api.post).toHaveBeenCalledWith("/open-finance/connections", { itemId: "item-1" });
  });

  it("desconecta mantendo os dados", async () => {
    vi.mocked(api.delete).mockResolvedValue(undefined);

    const { result } = renderHook(() => useDisconnectBank(), { wrapper: createWrapper() });
    await result.current.mutateAsync({ id: "c-1", keepData: true });

    expect(api.delete).toHaveBeenCalledWith("/open-finance/connections/c-1?keepData=true");
  });

  it("desconecta apagando os dados", async () => {
    vi.mocked(api.delete).mockResolvedValue(undefined);

    const { result } = renderHook(() => useDisconnectBank(), { wrapper: createWrapper() });
    await result.current.mutateAsync({ id: "c-1", keepData: false });

    expect(api.delete).toHaveBeenCalledWith("/open-finance/connections/c-1?keepData=false");
  });
});

describe("cartoes", () => {
  it("busca as faturas da conta", async () => {
    vi.mocked(api.get).mockResolvedValue([{ id: "b-1" }]);

    const { result } = renderHook(() => useCardBills("a-1"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.data).toEqual([{ id: "b-1" }]));
    expect(api.get).toHaveBeenCalledWith("/open-finance/accounts/a-1/bills");
  });

  it("nao busca faturas sem conta selecionada", () => {
    renderHook(() => useCardBills(null), { wrapper: createWrapper() });

    expect(api.get).not.toHaveBeenCalled();
  });

  it("busca as parcelas comprometidas quando habilitado", async () => {
    vi.mocked(api.get).mockResolvedValue({ total: 100, months: [] });

    const { result } = renderHook(() => useCommitments(true), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.data?.total).toBe(100));
    expect(api.get).toHaveBeenCalledWith("/open-finance/commitments");
  });

  it("nao busca parcelas quando desabilitado", () => {
    renderHook(() => useCommitments(false), { wrapper: createWrapper() });

    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("atualizar agora", () => {
  it("pede a atualizacao da conexao e recarrega a lista", async () => {
    vi.mocked(api.post).mockResolvedValue({ bankRefresh: "requested" });
    const { invalidate, wrapper } = wrapperWithClient();

    const { result } = renderHook(() => useSyncBank(), { wrapper });
    await expect(result.current.mutateAsync("c-1")).resolves.toEqual({ bankRefresh: "requested" });

    expect(api.post).toHaveBeenCalledWith("/open-finance/connections/c-1/sync", {});
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["open-finance", "connections", "user-1"] });
  });

  it("consulta de novo enquanto houver atualizacao em andamento", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(api.get)
        .mockResolvedValueOnce([{ ...connection, syncing: true }])
        .mockResolvedValue([{ ...connection, syncing: false }]);

      const { result } = renderHook(() => useOpenFinanceConnections(), { wrapper: createWrapper() });
      await waitFor(() => expect(result.current.connections[0]?.syncing).toBe(true));

      await vi.advanceTimersByTimeAsync(10_000);
      await waitFor(() => expect(result.current.connections[0]?.syncing).toBe(false));

      await vi.advanceTimersByTimeAsync(30_000);
      expect(api.get).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("recarrega os dados do banco quando a atualizacao termina", () => {
    const { invalidate, wrapper } = wrapperWithClient();
    const { rerender } = renderHook(({ list }) => useRefreshWhenSyncEnds(list), {
      wrapper,
      initialProps: { list: [{ ...connection, syncing: true }] },
    });

    expect(invalidate).not.toHaveBeenCalled();

    rerender({ list: [{ ...connection, syncing: false }] });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["transactions-summary"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["dashboard"] });
    // A detecção de transferências roda depois do sync: sugestões novas precisam aparecer.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["transfer-suggestions"] });
  });

  it("nao recarrega sem atualizacao concluida", () => {
    const { invalidate, wrapper } = wrapperWithClient();
    const { rerender } = renderHook(({ list }) => useRefreshWhenSyncEnds(list), {
      wrapper,
      initialProps: { list: [connection] },
    });

    rerender({ list: [{ ...connection, lastSyncedAt: "2026-11-06T11:00:00.000Z" }] });

    expect(invalidate).not.toHaveBeenCalled();
  });

  it.each([
    [new ApiError("x", 429, { code: "OPEN_FINANCE_SYNC_COOLDOWN", retryAfterSeconds: 61 }), { kind: "cooldown", retryAfterMinutes: 2 }],
    [new ApiError("x", 429, { code: "OPEN_FINANCE_SYNC_COOLDOWN" }), { kind: "cooldown", retryAfterMinutes: 1 }],
    [new ApiError("x", 429, null), { kind: "other" }],
    [new ApiError("x", 409, { code: "OPEN_FINANCE_RECONNECT_REQUIRED" }), { kind: "reconnect" }],
    [new ApiError("x", 500, null), { kind: "other" }],
    [new Error("rede"), { kind: "other" }],
  ])("classifica o erro de atualizacao %#", (error, expected) => {
    expect(describeSyncError(error)).toEqual(expected);
  });
});

describe("isConsentRequiredError", () => {
  it("reconhece o codigo do backend", () => {
    expect(isConsentRequiredError(new ApiError("x", 403, { code: "OPEN_FINANCE_CONSENT_REQUIRED" }))).toBe(true);
  });

  it("nao confunde com outros 403", () => {
    expect(isConsentRequiredError(new ApiError("x", 403, { code: "OUTRO" }))).toBe(false);
    expect(isConsentRequiredError(new Error("x"))).toBe(false);
  });
});
