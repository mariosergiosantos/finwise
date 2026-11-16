import { env } from '../config/env';
import type { ChatMessage, ChatRequest, ChatTurn, ToolCall } from './ai-chat/types';

export const ANTHROPIC_MODEL = env.ANTHROPIC_MODEL;

const ANTHROPIC_VERSION = '2023-06-01';
const MAX_TOKENS = 4096;
const JSON_INSTRUCTION = 'Responda apenas com JSON valido, sem markdown e sem texto fora do JSON.';

interface AnthropicResponse {
  content?: Array<{ type: string; text?: string; id?: string; name?: string; input?: unknown }>;
  stop_reason?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string };
}

type AnthropicBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicBlock[];
}

/**
 * Converte o historico canonico para o formato da Anthropic. Resultados de ferramenta
 * consecutivos viram UM unico turno `user` com varios blocos `tool_result` (exigencia da API).
 */
export function toAnthropicMessages(messages: ChatMessage[]): AnthropicMessage[] {
  const result: AnthropicMessage[] = [];

  for (const message of messages) {
    if (message.role === 'user') {
      result.push({ role: 'user', content: message.content });
    } else if (message.role === 'assistant') {
      const blocks: AnthropicBlock[] = [];
      if (message.content) blocks.push({ type: 'text', text: message.content });
      for (const call of message.toolCalls ?? []) {
        blocks.push({ type: 'tool_use', id: call.id, name: call.name, input: call.args ?? {} });
      }
      result.push({ role: 'assistant', content: blocks.length > 0 ? blocks : message.content });
    } else {
      const block: AnthropicBlock = {
        type: 'tool_result',
        tool_use_id: message.toolCallId,
        content: message.content,
        ...(message.isError ? { is_error: true } : {}),
      };
      const last = result[result.length - 1];
      if (last && last.role === 'user' && Array.isArray(last.content) && last.content.every((b) => b.type === 'tool_result')) {
        last.content.push(block);
      } else {
        result.push({ role: 'user', content: [block] });
      }
    }
  }

  return result;
}

export const anthropicClient = {
  async chat(request: ChatRequest): Promise<ChatTurn> {
    const model = ANTHROPIC_MODEL;

    try {
      const startTime = performance.now();
      const response = await fetch(`${env.ANTHROPIC_BASE_URL}/v1/messages`, {
        method: 'POST',
        headers: {
          'x-api-key': env.ANTHROPIC_API_KEY ?? '',
          'anthropic-version': ANTHROPIC_VERSION,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: request.maxOutputTokens,
          system: request.system,
          ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
          ...(request.tools.length > 0
            ? {
                tools: request.tools.map((tool) => ({
                  name: tool.name,
                  description: tool.description,
                  input_schema: tool.parameters,
                })),
              }
            : {}),
          messages: toAnthropicMessages(request.messages),
        }),
        signal: AbortSignal.timeout(request.timeoutMs),
      });

      const body = (await response.json().catch(() => undefined)) as AnthropicResponse | undefined;
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${body?.error?.message ?? 'unknown error'}`);
      }

      const blocks = body?.content ?? [];
      const text = blocks
        .filter((block) => block.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text)
        .join('');
      const calls: ToolCall[] = blocks
        .filter((block) => block.type === 'tool_use' && typeof block.id === 'string' && typeof block.name === 'string')
        .map((block) => ({ id: block.id as string, name: block.name as string, args: block.input ?? {} }));
      const usage = {
        promptTokens: body?.usage?.input_tokens,
        completionTokens: body?.usage?.output_tokens,
      };

      const durationMs = Math.round(performance.now() - startTime);
      console.debug(`[Anthropic] chat successful | model=${model} toolCalls=${calls.length} durationMs=${durationMs}`);

      if (calls.length > 0) {
        return { kind: 'tool_calls', calls, text: text || undefined, usage };
      }
      if (text.length === 0) {
        throw new Error('empty response');
      }
      return { kind: 'final', text, usage };
    } catch (error: any) {
      console.error(`[Anthropic] chat failed: ${error.message} | model=${model}`);
      throw error;
    }
  },

  async generate(prompt: string, options?: { format?: 'json'; temperature?: number; timeoutMs?: number }): Promise<string> {
    const model = ANTHROPIC_MODEL;

    try {
      const startTime = performance.now();
      const response = await fetch(`${env.ANTHROPIC_BASE_URL}/v1/messages`, {
        method: 'POST',
        headers: {
          'x-api-key': env.ANTHROPIC_API_KEY ?? '',
          'anthropic-version': ANTHROPIC_VERSION,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: MAX_TOKENS,
          ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
          ...(options?.format === 'json' ? { system: JSON_INSTRUCTION } : {}),
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(options?.timeoutMs ?? env.AI_PROVIDER_TIMEOUT_MS),
      });

      const body = (await response.json()) as AnthropicResponse;
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${body.error?.message ?? 'unknown error'}`);
      }

      const text = (body.content ?? [])
        .filter((block) => block.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text)
        .join('');
      if (text.length === 0) {
        throw new Error('empty response');
      }

      const durationMs = Math.round(performance.now() - startTime);
      console.debug(`[Anthropic] call successful | model=${model} textLength=${text.length} durationMs=${durationMs}`);
      return text;
    } catch (error: any) {
      console.error(`[Anthropic] call failed: ${error.message} | model=${model}`);
      throw error;
    }
  },
};
