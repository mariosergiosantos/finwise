import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { describeChatError } from "@/lib/chat-errors";

const apiError = (status: number, body: unknown = {}) => new ApiError("x", status, body);

describe("describeChatError", () => {
  it.each([
    [402, {}, "upgrade", false],
    [403, { code: "AI_PROCESSING_DISABLED" }, "consent", false],
    [403, { code: "CHAT_SCOPE_FORBIDDEN" }, "scope", false],
    [403, {}, "scope", false],
    [404, { code: "CONVERSATION_NOT_FOUND" }, "not_found", false],
    [409, { code: "CHAT_BUSY" }, "busy", true],
    [429, { code: "CHAT_DAILY_LIMIT", message: "Limite diário atingido." }, "daily_limit", false],
    [429, { message: "Rate limit exceeded" }, "rate_limit", true],
    [503, { message: "Serviço fora do ar no momento." }, "unavailable", true],
    [504, {}, "timeout", true],
    [500, {}, "unknown", true],
  ] as const)("status %i %j vira %s (retentável: %s)", (status, body, kind, retryable) => {
    const info = describeChatError(apiError(status, body));
    expect(info.kind).toBe(kind);
    expect(info.retryable).toBe(retryable);
    expect(info.message.length).toBeGreaterThan(10);
  });

  it("usa a mensagem do servidor no limite diário e na indisponibilidade, e uma padrão sem ela", () => {
    expect(describeChatError(apiError(429, { code: "CHAT_DAILY_LIMIT", message: "Volte amanhã." })).message).toBe("Volte amanhã.");
    expect(describeChatError(apiError(429, { code: "CHAT_DAILY_LIMIT" })).message).toContain("amanhã");
    expect(describeChatError(apiError(503, { message: "Não foi possível verificar o seu plano." })).message).toBe("Não foi possível verificar o seu plano.");
    expect(describeChatError(apiError(503, null)).message).toContain("indisponível");
    expect(describeChatError(apiError(503, { message: 42, code: 7 })).message).toContain("indisponível");
  });

  it("reconhece timeout do cliente, falta de rede e erros desconhecidos", () => {
    expect(describeChatError(new DOMException("Tempo esgotado", "TimeoutError")).kind).toBe("timeout");
    expect(describeChatError(new DOMException("abortado", "AbortError")).kind).toBe("timeout");
    expect(describeChatError(new TypeError("Failed to fetch")).kind).toBe("network");
    expect(describeChatError(new Error("boom")).kind).toBe("unknown");
    expect(describeChatError(null).kind).toBe("unknown");
    expect(describeChatError("texto").kind).toBe("unknown");
  });
});
