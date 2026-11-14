import { env } from '../config/env';

export const OPENROUTER_MODEL = env.OPENROUTER_MODEL;

interface OpenRouterResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string };
}

export const openrouterClient = {
  async generate(prompt: string, options?: { format?: 'json'; temperature?: number; timeoutMs?: number }): Promise<string> {
    const model = OPENROUTER_MODEL;

    try {
      const startTime = performance.now();
      const response = await fetch(`${env.OPENROUTER_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
          ...(options?.format === 'json' ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: AbortSignal.timeout(options?.timeoutMs ?? env.AI_PROVIDER_TIMEOUT_MS),
      });

      const body = (await response.json()) as OpenRouterResponse;
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${body.error?.message ?? 'unknown error'}`);
      }

      const text = body.choices?.[0]?.message?.content;
      if (typeof text !== 'string' || text.length === 0) {
        throw new Error('empty response');
      }

      const durationMs = Math.round(performance.now() - startTime);
      console.debug(`[OpenRouter] call successful | model=${model} textLength=${text.length} durationMs=${durationMs}`);
      return text;
    } catch (error: any) {
      console.error(`[OpenRouter] call failed: ${error.message} | model=${model}`);
      throw error;
    }
  },
};
