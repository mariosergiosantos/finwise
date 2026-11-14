import { env } from '../config/env';

export const ANTHROPIC_MODEL = env.ANTHROPIC_MODEL;

const ANTHROPIC_VERSION = '2023-06-01';
const MAX_TOKENS = 4096;
const JSON_INSTRUCTION = 'Responda apenas com JSON valido, sem markdown e sem texto fora do JSON.';

interface AnthropicResponse {
  content?: Array<{ type: string; text?: string }>;
  error?: { message?: string };
}

export const anthropicClient = {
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
