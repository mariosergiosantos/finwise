import { ApiError } from "@/lib/api";

export type ChatErrorKind =
  | "upgrade"
  | "consent"
  | "scope"
  | "daily_limit"
  | "rate_limit"
  | "busy"
  | "not_found"
  | "unavailable"
  | "timeout"
  | "network"
  | "unknown";

export interface ChatErrorInfo {
  kind: ChatErrorKind;
  message: string;
  /** Vale oferecer "Tentar de novo" com a mesma pergunta. */
  retryable: boolean;
}

const UNAVAILABLE = "O assistente está indisponível no momento. Tente novamente em instantes.";

function bodyOf(error: ApiError): { message?: string; code?: string } {
  const body = (error.body ?? {}) as { message?: unknown; code?: unknown };
  return {
    message: typeof body.message === "string" ? body.message : undefined,
    code: typeof body.code === "string" ? body.code : undefined,
  };
}

/**
 * Traduz a falha de uma pergunta do chat numa mensagem que diz o que aconteceu e o que fazer.
 * Os códigos vêm do ai-service (`code` no corpo); o rate limit do gateway não tem `code`.
 */
export function describeChatError(error: unknown): ChatErrorInfo {
  const name = (error as { name?: string } | null)?.name;
  if (name === "TimeoutError" || name === "AbortError") {
    return { kind: "timeout", retryable: true, message: "A resposta demorou mais que o esperado. Tente uma pergunta mais específica." };
  }

  if (!(error instanceof ApiError)) {
    // `fetch` rejeita com TypeError quando não há rede.
    if (error instanceof TypeError) {
      return { kind: "network", retryable: true, message: "Não foi possível conectar. Verifique sua internet e tente de novo." };
    }
    return { kind: "unknown", retryable: true, message: "Não foi possível obter a resposta. Tente novamente." };
  }

  const { message, code } = bodyOf(error);

  switch (error.status) {
    case 402:
      return { kind: "upgrade", retryable: false, message: "O chat com seus dados está disponível nos planos pagos." };
    case 403:
      if (code === "AI_PROCESSING_DISABLED") {
        return {
          kind: "consent",
          retryable: false,
          message: "Ative o processamento por IA nas configurações de privacidade para conversar com seus dados.",
        };
      }
      return { kind: "scope", retryable: false, message: "Você não tem acesso a essa visão dos dados. Escolha outra visão no topo da tela." };
    case 404:
      return { kind: "not_found", retryable: false, message: "Essa conversa não existe mais. Comece uma nova conversa." };
    case 409:
      return { kind: "busy", retryable: true, message: "O assistente ainda está respondendo à pergunta anterior. Aguarde um instante." };
    case 429:
      if (code === "CHAT_DAILY_LIMIT") {
        return { kind: "daily_limit", retryable: false, message: message ?? "Você atingiu o limite diário de perguntas. Tente novamente amanhã." };
      }
      return { kind: "rate_limit", retryable: true, message: "Você enviou muitas perguntas em pouco tempo. Aguarde um minuto e tente de novo." };
    case 503:
      return { kind: "unavailable", retryable: true, message: message ?? UNAVAILABLE };
    case 504:
      return { kind: "timeout", retryable: true, message: "A resposta demorou mais que o esperado. Tente uma pergunta mais específica." };
    default:
      return { kind: "unknown", retryable: true, message: "Não foi possível obter a resposta. Tente novamente." };
  }
}
