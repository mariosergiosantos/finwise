/**
 * Tipos canonicos do chat com tool calling. Cada provedor traduz de/para estes tipos
 * (Anthropic `tool_use`, OpenAI `tool_calls`, Gemini `functionCall`), de modo que o
 * orquestrador do chat nao conhece o formato de nenhum provedor.
 */

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema (type: object) dos argumentos. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** Argumentos como o modelo enviou; nao confiavel ate passar pelo Zod da ferramenta. */
  args: unknown;
}

export type ChatMessage =
  | { role: 'user'; content: string }
  | {
      role: 'assistant';
      content: string;
      toolCalls?: ToolCall[];
      /**
       * Payload original do provedor para este turno (ex.: parts do Gemini com
       * `thoughtSignature`). Deve ser reenviado no turno seguinte, so ao mesmo provedor.
       */
      providerRaw?: unknown;
    }
  | { role: 'tool'; toolCallId: string; name: string; content: string; isError?: boolean };

export interface ChatRequest {
  system: string;
  messages: ChatMessage[];
  tools: ToolDefinition[];
  maxOutputTokens: number;
  temperature?: number;
  timeoutMs: number;
}

export interface ChatUsage {
  promptTokens?: number;
  completionTokens?: number;
}

export type ChatTurn =
  | { kind: 'final'; text: string; usage?: ChatUsage }
  | { kind: 'tool_calls'; calls: ToolCall[]; text?: string; usage?: ChatUsage; providerRaw?: unknown };

/** Como o provedor lida com ferramentas. `none` = fora do chat com tools. */
export type ToolMode = 'native' | 'prompted' | 'none';
