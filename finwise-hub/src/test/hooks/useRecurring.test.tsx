import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useCreateRecurring, useDeleteRecurring, useRecurring, useSetRecurringActive } from "@/hooks/useRecurring";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useAuth");
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "user-1", email: "t@t.com" } } as never);
});

describe("useRecurring", () => {
  it("busca GET /transactions/recurring", async () => {
    vi.mocked(api.get).mockResolvedValue([{ id: "r1" }]);

    const { result } = renderHook(() => useRecurring(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/transactions/recurring");
  });

  it("não busca com enabled=false nem sem usuário", () => {
    renderHook(() => useRecurring(false), { wrapper: createWrapper() });
    vi.mocked(useAuth).mockReturnValue({ user: null } as never);
    renderHook(() => useRecurring(true), { wrapper: createWrapper() });

    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("useCreateRecurring", () => {
  const input = { description: "Notebook", amount: 400, type: "expense" as const, categoryId: "c1", startDate: "2026-11-10", totalInstallments: 10 };

  it("chama POST /transactions/recurring com os dados", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "r1", generatedNow: 1 });

    const { result } = renderHook(() => useCreateRecurring(), { wrapper: createWrapper() });
    result.current.mutate(input);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.post).toHaveBeenCalledWith("/transactions/recurring", input);
  });

  it("atualiza a lista de regras, as transações, os totais, o painel e os saldos", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "r1", generatedNow: 1 });
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useCreateRecurring(), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    });
    result.current.mutate(input);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const keys = invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0]);
    expect(keys).toEqual(expect.arrayContaining(["recurring", "transactions", "transactions-summary", "dashboard", "accounts", "accounts-summary"]));
  });
});

describe("useSetRecurringActive", () => {
  it("chama PATCH com o novo estado", async () => {
    vi.mocked(api.patch).mockResolvedValue({ id: "r1", active: false });

    const { result } = renderHook(() => useSetRecurringActive(), { wrapper: createWrapper() });
    result.current.mutate({ id: "r1", active: false });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.patch).toHaveBeenCalledWith("/transactions/recurring/r1", { active: false });
  });

  it("avisa o motivo quando a API recusa (ex.: parcelamento não pausa)", async () => {
    vi.mocked(api.patch).mockRejectedValue(new Error("Parcelamento nao pode ser pausado."));

    const { result } = renderHook(() => useSetRecurringActive(), { wrapper: createWrapper() });
    result.current.mutate({ id: "r1", active: false });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledWith("Parcelamento nao pode ser pausado.");
  });

  it("usa um texto padrão quando o erro vem sem mensagem", async () => {
    vi.mocked(api.patch).mockRejectedValue(new Error(""));

    const { result } = renderHook(() => useSetRecurringActive(), { wrapper: createWrapper() });
    result.current.mutate({ id: "r1", active: true });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledWith("Não foi possível alterar o lançamento.");
  });
});

describe("useDeleteRecurring", () => {
  it("chama DELETE com o id", async () => {
    vi.mocked(api.delete).mockResolvedValue(undefined);

    const { result } = renderHook(() => useDeleteRecurring(), { wrapper: createWrapper() });
    result.current.mutate("r1");

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.delete).toHaveBeenCalledWith("/transactions/recurring/r1");
  });

  it("avisa quando a exclusão falha", async () => {
    vi.mocked(api.delete).mockRejectedValue(new Error("Lancamento nao encontrado."));

    const { result } = renderHook(() => useDeleteRecurring(), { wrapper: createWrapper() });
    result.current.mutate("r1");

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledWith("Lancamento nao encontrado.");
  });

  it("usa um texto padrão quando o erro vem sem mensagem", async () => {
    vi.mocked(api.delete).mockRejectedValue(new Error(""));

    const { result } = renderHook(() => useDeleteRecurring(), { wrapper: createWrapper() });
    result.current.mutate("r1");

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(toast.error).toHaveBeenCalledWith("Não foi possível excluir o lançamento.");
  });
});
