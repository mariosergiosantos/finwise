import { geminiModel } from './gemini';
import { ollamaClient, OLLAMA_MODEL } from './ollama';
import { Logged } from './logger.decorator';
import type { ContextualLogger } from './logger';
import { getLogger } from './logger-instance';

export interface AIResponse {
  text: string;
  provider: 'gemini' | 'ollama';
  durationMs: number;
}

export interface AIProvider {
  generate(prompt: string, options?: { format?: 'json' }): Promise<string>;
  name: 'gemini' | 'ollama';
}


class GeminiProvider implements AIProvider {
  name = 'gemini' as const;
  async generate(prompt: string, options?: { format?: 'json' }): Promise<string> {
    const result = await geminiModel.generateContent(prompt);

    return result.response.text();
  }
}

class OllamaProvider implements AIProvider {
  name = 'ollama' as const;
  async generate(prompt: string, options?: { format?: 'json' }): Promise<string> {
    const response = await ollamaClient.generate({
      model: OLLAMA_MODEL,
      prompt,
      stream: false,
      format: options?.format,
    } as any);

    if (response && typeof response === 'object' && 'response' in response) {
      return (response as any).response;
    }

    return String(response);
  }
}

@Logged('AIAdapter')
export class AIAdapter {
  private providers: AIProvider[];
  private logger!: ContextualLogger;

  constructor() {
    this.providers = [
      new GeminiProvider(),
      new OllamaProvider()
    ];
  }

  async generate(prompt: string, options?: { format?: 'json' }): Promise<AIResponse> {
    let lastError: Error | null = null;

    for (const provider of this.providers) {
      try {
        this.logger.debug(`Attempting to generate content with provider: ${provider.name}`);
        const startTime = performance.now();
        const text = await provider.generate(prompt, options);
        const endTime = performance.now();
        const durationMs = Math.round(endTime - startTime);

        this.logger.info(
          { 
            provider: provider.name, 
            textLength: text.length,
            durationMs 
          }, 
          `Successfully generated content using ${provider.name}`
        );
        return { text, provider: provider.name, durationMs };
      } catch (error: any) {

        this.logger.warn(
          { error: error.message, provider: provider.name },
          `Error in provider ${provider.name}, attempting fallback`
        );
        lastError = error;
        // Continua para o próximo provedor (fallback)
      }
    }

    const errorMessage = `All AI providers failed. Last error: ${lastError?.message}`;
    this.logger.error(
      { error: lastError },
      errorMessage
    );
    throw new Error(errorMessage);
  }
}

// Lazy initialization do aiAdapter com logger global
let aiAdapterInstance: AIAdapter | null = null;

export function getAIAdapter(): AIAdapter {
  if (!aiAdapterInstance) {
    try {
      aiAdapterInstance = new AIAdapter();
    } catch {
      // Se algo falhar, tenta novamente
      aiAdapterInstance = new AIAdapter();
    }
  }
  return aiAdapterInstance;
}

// Export a instância global para compatibilidade retroativa
export const aiAdapter = {
  generate: (prompt: string, options?: { format?: 'json' }) => getAIAdapter().generate(prompt, options),
} as AIAdapter;
