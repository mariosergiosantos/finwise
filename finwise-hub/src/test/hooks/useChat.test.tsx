import { type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope } from "@/hooks/useDataScope";
import {
  CHAT_CLIENT_TIMEOUT_MS,
  useChatConversations,
  useChatMessages,
  useClearChatHistory,
  useDeleteChatConversation,
  useSendChatMessage,
  type ChatMessage,
  type ChatReply,
} from "@/hooks/useChat";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useDataScope", () => ({ useDataScope: vi.fn() }));

const mockUser = { id: "user-1", email: "t@t.com" };

let queryClient: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const reply: ChatReply = {
  conversationId: "c-1",
  message: { id: "m-2", role: "assistant", content: "Você gastou R$ 350,00.", createdAt: "2026-11-15T12:00:00Z" },
  meta: { steps: 1, toolsUsed: ["aggregate_transactions"], provider: "gemini", degraded: false, partial: false },
};

beforeEach(() => {
  vi.clearAllMocks();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false } as never);
  vi.mocked(useDataScope).mockReturnValue({ scope: "family" } as never);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useChatConversations", () => {
  it("lista as conversas em GET /ai-chat/conversations e usa a chave com o usuário", async () => {
    vi.mocked(api.get).mockResolvedValue({ conversations: [{ id: "c-1", title: "Gastos", createdAt: "", lastMessageAt: "" }] });

    const { result } = renderHook(() => useChatConversations(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/ai-chat/conversations");
    expect(result.current.data).toEqual([{ id: "c-1", title: "Gastos", createdAt: "", lastMessageAt: "" }]);
    expect(queryClient.getQueryData(["chat-conversations", "user-1"])).toBeDefined();
  });

  it("não consulta sem usuário logado", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false } as never);
    renderHook(() => useChatConversations(), { wrapper });
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("useChatMessages", () => {
  it("carrega as mensagens da conversa escolhida", async () => {
    vi.mocked(api.get).mockResolvedValue({ messages: [{ id: "m-1", role: "user", content: "oi", createdAt: "" }] });

    const { result } = renderHook(() => useChatMessages("c-1"), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/ai-chat/conversations/c-1/messages");
    expect(result.current.data).toHaveLength(1);
    expect(queryClient.getQueryData(["chat-messages", "user-1", "c-1"])).toBeDefined();
  });

  it("não consulta sem conversa escolhida nem sem usuário", () => {
    renderHook(() => useChatMessages(null), { wrapper });
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false } as never);
    renderHook(() => useChatMessages("c-1"), { wrapper });
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("useSendChatMessage", () => {
  it("envia a pergunta com a visão dos dados atual e um sinal de cancelamento", async () => {
    vi.mocked(api.post).mockResolvedValue(reply);

    const { result } = renderHook(() => useSendChatMessage(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ content: "quanto gastei?", conversationId: "c-1" });
    });

    expect(api.post).toHaveBeenCalledWith(
      "/ai-chat/messages",
      { content: "quanto gastei?", conversationId: "c-1", scope: "family" },
      { signal: expect.any(AbortSignal) },
    );
  });

  it("conversa nova: coloca a troca no cache e atualiza a lista de conversas", async () => {
    vi.mocked(api.post).mockResolvedValue(reply);
    vi.mocked(api.get).mockResolvedValue({ messages: [], conversations: [] });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useSendChatMessage(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ content: "quanto gastei?" });
    });

    const cached = queryClient.getQueryData<ChatMessage[]>(["chat-messages", "user-1", "c-1"]);
    expect(cached).toHaveLength(2);
    expect(cached?.[0]).toMatchObject({ role: "user", content: "quanto gastei?", scope: "family" });
    expect(cached?.[1]).toMatchObject({ id: "m-2", role: "assistant", content: "Você gastou R$ 350,00.", scope: "family" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["chat-conversations"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["chat-messages", "user-1", "c-1"] });
  });

  it("conversa existente: acrescenta ao histórico já carregado e não inventa histórico que não foi carregado", async () => {
    vi.mocked(api.post).mockResolvedValue(reply);
    vi.mocked(api.get).mockResolvedValue({ messages: [] });
    const history: ChatMessage = { id: "m-0", role: "user", content: "antes", createdAt: "" };
    queryClient.setQueryData(["chat-messages", "user-1", "c-1"], [history]);

    const { result } = renderHook(() => useSendChatMessage(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ content: "e agora?", conversationId: "c-1" });
    });
    expect(queryClient.getQueryData<ChatMessage[]>(["chat-messages", "user-1", "c-1"])?.map((m) => m.content)).toEqual([
      "antes",
      "e agora?",
      "Você gastou R$ 350,00.",
    ]);

    // outra conversa, sem histórico no cache: o cache continua vazio (o refetch traz o servidor)
    vi.mocked(api.post).mockResolvedValue({ ...reply, conversationId: "c-9" });
    await act(async () => {
      await result.current.mutateAsync({ content: "oi", conversationId: "c-9" });
    });
    expect(queryClient.getQueryData(["chat-messages", "user-1", "c-9"])).toBeUndefined();
  });

  it("desiste depois do prazo do gateway com um erro de timeout", async () => {
    vi.useFakeTimers();
    vi.mocked(api.post).mockImplementation(
      (_path, _body, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => reject(options.signal?.reason));
        }),
    );

    const { result } = renderHook(() => useSendChatMessage(), { wrapper });
    act(() => result.current.mutate({ content: "demora" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHAT_CLIENT_TIMEOUT_MS + 10);
    });

    expect(result.current.isError).toBe(true);
    expect((result.current.error as Error).name).toBe("TimeoutError");
  });

  it("cancela o temporizador quando a resposta chega a tempo (nada é abortado depois)", async () => {
    vi.useFakeTimers();
    vi.mocked(api.post).mockResolvedValue(reply);

    const { result } = renderHook(() => useSendChatMessage(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ content: "oi" });
    });
    const signal = vi.mocked(api.post).mock.calls[0][2]?.signal as AbortSignal;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHAT_CLIENT_TIMEOUT_MS * 2);
    });

    expect(signal.aborted).toBe(false);
  });
});

describe("apagar conversas", () => {
  it("apaga uma conversa, remove o cache das mensagens e atualiza a lista", async () => {
    vi.mocked(api.delete).mockResolvedValue({});
    queryClient.setQueryData(["chat-messages", "user-1", "c-1"], []);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useDeleteChatConversation(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync("c-1");
    });

    expect(api.delete).toHaveBeenCalledWith("/ai-chat/conversations/c-1");
    expect(queryClient.getQueryData(["chat-messages", "user-1", "c-1"])).toBeUndefined();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["chat-conversations"] });
  });

  it("limpa todo o histórico e descarta qualquer mensagem em cache", async () => {
    vi.mocked(api.delete).mockResolvedValue({ deleted: 3 });
    queryClient.setQueryData(["chat-messages", "user-1", "c-1"], []);
    queryClient.setQueryData(["chat-messages", "user-1", "c-2"], []);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useClearChatHistory(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(api.delete).toHaveBeenCalledWith("/ai-chat/conversations");
    expect(queryClient.getQueryData(["chat-messages", "user-1", "c-1"])).toBeUndefined();
    expect(queryClient.getQueryData(["chat-messages", "user-1", "c-2"])).toBeUndefined();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["chat-conversations"] });
  });
});
