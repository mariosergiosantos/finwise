import { env } from '../config/env';

const JSON_INSTRUCTION = 'Responda apenas com JSON valido, sem markdown e sem texto fora do JSON.';

// Modelos de raciocinio (ex.: Qwen3) podem devolver o "pensamento" dentro do content.
const THINK_BLOCK = /<think>[\s\S]*?(<\/think>|$)/gi;

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string } | string;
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
}

export interface OpenAICompatibleClient {
  generate(prompt: string, options?: { format?: 'json'; temperature?: number; timeoutMs?: number }): Promise<string>;
}

function errorMessage(body: ChatCompletionResponse | undefined): string {
  if (!body?.error) return 'unknown error';
  return typeof body.error === 'string' ? body.error : (body.error.message ?? 'unknown error');
}

export function createOpenAICompatibleClient(config: OpenAICompatibleConfig): OpenAICompatibleClient {
  const url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;

  return {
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
