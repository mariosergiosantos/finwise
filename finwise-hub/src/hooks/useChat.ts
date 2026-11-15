import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { retryUnlessUpgradeRequired } from "@/lib/plan-gate";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope } from "@/hooks/useDataScope";

/**
 * Chat com os dados ("Conversar com meus dados"): domínio `/ai-chat/*` (ai-service).
 * A IA consulta os dados do usuário no backend; aqui só se envia a pergunta e se mostra a resposta.
 */

/** O gateway espera 90s e o ai-service responde em até ~80s: o cliente desiste um pouco depois. */
export const CHAT_CLIENT_TIMEOUT_MS = 95_000;
export const CHAT_MAX_MESSAGE_LENGTH = 1000;
/** Quanto tempo o histórico fica guardado no servidor (AI_CHAT_RETENTION_DAYS). */
export const CHAT_RETENTION_DAYS = 90;

export interface ChatConversation {
  id: string;
  title: string | null;
  createdAt: string;
  lastMessageAt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Visão dos dados usada na pergunta: self, family ou o id de um membro. */
  scope?: string | null;
  status?: string;
  createdAt: string;
}

export interface ChatReply {
  conversationId: string;
  message: { id: string; role: "assistant"; content: string; createdAt: string };
  meta: { steps: number; toolsUsed: string[]; provider: string; degraded: boolean; partial: boolean };
}

export interface SendChatMessageInput {
  content: string;
  /** Sem id, a pergunta abre uma conversa nova. */
  conversationId?: string;
}

const conversationsKey = (userId?: string) => ["chat-conversations", userId] as const;
const messagesKey = (userId: string | undefined, conversationId: string | null | undefined) =>
  ["chat-messages", userId, conversationId] as const;

export function useChatConversations() {
  const { user } = useAuth();

  return useQuery({
    queryKey: conversationsKey(user?.id),
    queryFn: async () => (await api.get<{ conversations: ChatConversation[] }>("/ai-chat/conversations")).conversations,
    enabled: !!user,
    retry: retryUnlessUpgradeRequired,
  });
}

export function useChatMessages(conversationId: string | null) {
  const { user } = useAuth();

  return useQuery({
    queryKey: messagesKey(user?.id, conversationId),
    queryFn: async () =>
      (await api.get<{ messages: ChatMessage[] }>(`/ai-chat/conversations/${conversationId}/messages`)).messages,
    enabled: !!user && !!conversationId,
    retry: retryUnlessUpgradeRequired,
  });
}

/**
 * Envia uma pergunta. A visão dos dados (`scope`) é a que está selecionada no topo da tela no
 * momento do envio. Ao responder, a conversa entra no cache na hora (sem esperar o refetch).
 */
export function useSendChatMessage() {
  const { user } = useAuth();
  const { scope } = useDataScope();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ content, conversationId }: SendChatMessageInput) => {
      // Desiste depois do gateway: sem isto a pergunta travaria a tela se a conexão ficasse pendurada.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new DOMException("Tempo esgotado", "TimeoutError")), CHAT_CLIENT_TIMEOUT_MS);

      try {
        return await api.post<ChatReply>("/ai-chat/messages", { content, conversationId, scope }, { signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    },
    onSuccess: (reply, variables) => {
      const sentAt = new Date().toISOString();
      const asked: ChatMessage = { id: `local-${reply.message.id}`, role: "user", content: variables.content, scope, createdAt: sentAt };
      const answered: ChatMessage = { ...reply.message, scope };
      const key = messagesKey(user?.id, reply.conversationId);

      // Conversa nova: o cache é só esta troca. Conversa existente: só acrescenta se o histórico já foi carregado.
      queryClient.setQueryData<ChatMessage[] | undefined>(key, (previous) =>
        variables.conversationId ? (previous ? [...previous, asked, answered] : previous) : [asked, answered],
      );
      queryClient.invalidateQueries({ queryKey: key });
      queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });
    },
  });
}

export function useDeleteChatConversation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (conversationId: string) => api.delete(`/ai-chat/conversations/${conversationId}`),
    onSuccess: (_data, conversationId) => {
      queryClient.removeQueries({ queryKey: messagesKey(user?.id, conversationId) });
      queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });
    },
  });
}

export function useClearChatHistory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.delete<{ deleted: number }>("/ai-chat/conversations"),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["chat-messages"] });
      queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });
    },
  });
}
