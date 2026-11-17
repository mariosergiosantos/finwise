import { env } from '../config/env';
import { extractJsonObject, THINK_BLOCK } from './ai-chat/json-extract';
import type { ChatMessage, ChatRequest, ChatTurn, ToolCall } from './ai-chat/types';

const JSON_INSTRUCTION = 'Responda apenas com JSON valido, sem markdown e sem texto fora do JSON.';

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }>;
    };
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string } | string;
}

// Alguns modelos locais (ex.: Qwen) emitem a chamada como texto em vez de `tool_calls`.
const TEXT_TOOL_CALL = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;

function parseArguments(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw ?? {};
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

/** Extrai chamadas escritas como `<tool_call>{"name":..., "arguments":{...}}</tool_call>`. */
export function parseTextToolCalls(content: string): ToolCall[] {
  const calls: ToolCall[] = [];
  for (const match of content.matchAll(TEXT_TOOL_CALL)) {
    const parsed = extractJsonObject(match[1]) as { name?: unknown; arguments?: unknown } | undefined;
    if (parsed && typeof parsed.name === 'string') {
      calls.push({ id: `text_call_${calls.length}`, name: parsed.name, args: parseArguments(parsed.arguments) });
    }
  }
  return calls;
}

export function toOpenAIMessages(system: string, messages: ChatMessage[]): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [{ role: 'system', content: system }];

  for (const message of messages) {
    if (message.role === 'user') {
      result.push({ role: 'user', content: message.content });
    } else if (message.role === 'assistant') {
      result.push({
        role: 'assistant',
        content: message.content || null,
        ...(message.toolCalls && message.toolCalls.length > 0
          ? {
              tool_calls: message.toolCalls.map((call) => ({
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
              })),
            }
          : {}),
      });
    } else {
      result.push({ role: 'tool', tool_call_id: message.toolCallId, content: message.content });
    }
  }

  return result;
}

export interface OpenAICompatibleConfig {
  /** Nome usado nos logs (ex.: "OpenRouter", "LMStudio"). */
  name: string;
  /** URL base ate o prefixo da versao, ex.: `https://openrouter.ai/api/v1` ou `http://localhost:1234/v1`. */
  baseUrl: string;
  /** Enviado como `Authorization: Bearer` somente quando definido. */
  apiKey?: string;
  model: string;
  /**
   * Como pedir JSON quando `format: 'json'`:
   * - `response_format`: envia `response_format: { type: 'json_object' }` (OpenAI/OpenRouter).
   * - `system_prompt`: instrui via mensagem de sistema; para servidores que nao aceitam
   *   `json_object` (o LM Studio so aceita `text` e `json_schema`).
   */
  jsonMode: 'response_format' | 'system_prompt';
  /** Enviado como `reasoning_effort` quando definido (ex.: `none` para modelos locais que raciocinam). */
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
}

export interface OpenAICompatibleClient {
  generate(prompt: string, options?: { format?: 'json'; temperature?: number; timeoutMs?: number }): Promise<string>;
  chat(request: ChatRequest): Promise<ChatTurn>;
}

function errorMessage(body: ChatCompletionResponse | undefined): string {
  if (!body?.error) return 'unknown error';
  return typeof body.error === 'string' ? body.error : (body.error.message ?? 'unknown error');
}

export function createOpenAICompatibleClient(config: OpenAICompatibleConfig): OpenAICompatibleClient {
  const url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;

  return {
    async chat(request) {
      const { model, name } = config;

      try {
        const startTime = performance.now();
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: toOpenAIMessages(request.system, request.messages),
            stream: false,
            max_tokens: request.maxOutputTokens,
            ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
            ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
            ...(request.tools.length > 0
              ? {
                  tools: request.tools.map((tool) => ({
                    type: 'function',
                    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
                  })),
                  tool_choice: 'auto',
                }
              : {}),
          }),
          signal: AbortSignal.timeout(request.timeoutMs),
        });

        const body = (await response.json().catch(() => undefined)) as ChatCompletionResponse | undefined;
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${errorMessage(body)}`);
        }

        const message = body?.choices?.[0]?.message;
        const rawText = typeof message?.content === 'string' ? message.content : '';
        const text = rawText.replace(THINK_BLOCK, '').trim();
        const usage = { promptTokens: body?.usage?.prompt_tokens, completionTokens: body?.usage?.completion_tokens };

        const nativeCalls: ToolCall[] = (message?.tool_calls ?? [])
          .filter((call) => typeof call.function?.name === 'string')
          .map((call, index) => ({
            id: call.id || `call_${index}`,
            name: call.function?.name as string,
            args: parseArguments(call.function?.arguments),
          }));
        const calls = nativeCalls.length > 0 ? nativeCalls : parseTextToolCalls(text);

        const durationMs = Math.round(performance.now() - startTime);
        console.debug(`[${name}] chat successful | model=${model} toolCalls=${calls.length} durationMs=${durationMs}`);

        if (calls.length > 0) {
          const visibleText = text.replace(TEXT_TOOL_CALL, '').trim();
          return { kind: 'tool_calls', calls, text: visibleText || undefined, usage };
        }
        if (text.length === 0) {
          throw new Error('empty response');
        }
        return { kind: 'final', text, usage };
      } catch (error: any) {
        console.error(`[${name}] chat failed: ${error.message} | model=${model}`);
        throw error;
      }
    },

    async generate(prompt, options) {
      const { model, name } = config;
      const wantsJson = options?.format === 'json';

      const messages = [
        ...(wantsJson && config.jsonMode === 'system_prompt' ? [{ role: 'system', content: JSON_INSTRUCTION }] : []),
        { role: 'user', content: prompt },
      ];

      try {
        const startTime = performance.now();
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages,
            stream: false,
            ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
            ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
            ...(wantsJson && config.jsonMode === 'response_format' ? { response_format: { type: 'json_object' } } : {}),
          }),
          signal: AbortSignal.timeout(options?.timeoutMs ?? env.AI_PROVIDER_TIMEOUT_MS),
        });

        const body = (await response.json().catch(() => undefined)) as ChatCompletionResponse | undefined;
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${errorMessage(body)}`);
        }

        const raw = body?.choices?.[0]?.message?.content;
        const text = typeof raw === 'string' ? raw.replace(THINK_BLOCK, '').trim() : '';
        if (text.length === 0) {
          throw new Error('empty response');
        }

        const durationMs = Math.round(performance.now() - startTime);
        console.debug(`[${name}] call successful | model=${model} textLength=${text.length} durationMs=${durationMs}`);
        return text;
      } catch (error: any) {
        console.error(`[${name}] call failed: ${error.message} | model=${model}`);
        throw error;
      }
    },
  };
}
