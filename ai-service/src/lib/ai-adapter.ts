import { env } from '../config/env';
import { geminiModel } from './gemini';
import { lmstudioClient } from './lmstudio';
import { openrouterClient } from './openrouter';
import { anthropicClient } from './anthropic';

export const AI_PROVIDER_NAMES = ['anthropic', 'openrouter', 'gemini', 'lmstudio'] as const;

export interface GenerateOptions {
  format?: 'json';
  /** 0 = deterministico (classificacao/extracao). Omitido = padrao do provedor. */
  temperature?: number;
}

export interface AIResponse {
  text: string;
  provider: AIProvider['name'];
  durationMs: number;
}

export interface AIProvider {
  generate(prompt: string, options?: GenerateOptions): Promise<string>;
  name: (typeof AI_PROVIDER_NAMES)[number];
}

type AIProviderName = AIProvider['name'];

class GeminiProvider implements AIProvider {
  name = 'gemini' as const;

  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    const result = await geminiModel.generateContent(prompt, options);
    return result.response.text();
  }
}

class OpenRouterProvider implements AIProvider {
  name = 'openrouter' as const;

  generate(prompt: string, options?: GenerateOptions): Promise<string> {
    return openrouterClient.generate(prompt, options);
  }
}

class AnthropicProvider implements AIProvider {
  name = 'anthropic' as const;

  generate(prompt: string, options?: GenerateOptions): Promise<string> {
    return anthropicClient.generate(prompt, options);
  }
}

class LMStudioProvider implements AIProvider {
  name = 'lmstudio' as const;

  generate(prompt: string, options?: GenerateOptions): Promise<string> {
    return lmstudioClient.generate(prompt, options);
  }
}

const providerFactories: Record<AIProviderName, () => AIProvider> = {
  anthropic: () => new AnthropicProvider(),
  openrouter: () => new OpenRouterProvider(),
  gemini: () => new GeminiProvider(),
  lmstudio: () => new LMStudioProvider(),
};

function resolveProviders(): AIProvider[] {
  const configured = (process.env.AI_PROVIDERS || 'gemini,lmstudio')
    .split(',')
    .map((provider) => provider.trim().toLowerCase())
    .filter((provider): provider is AIProviderName => (AI_PROVIDER_NAMES as readonly string[]).includes(provider));

  const providers = configured.map((provider) => providerFactories[provider]());
  return providers.length > 0 ? providers : [new GeminiProvider(), new LMStudioProvider()];
}

export class AIAdapter {
  private providers: AIProvider[];
  private timeoutMs: number;

  constructor(timeoutMs: number = env.AI_PROVIDER_TIMEOUT_MS) {
    this.providers = resolveProviders();
    this.timeoutMs = timeoutMs;
  }

  private async generateWithTimeout(
    provider: AIProvider,
    prompt: string,
    options?: GenerateOptions,
  ): Promise<string> {
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      return await Promise.race([
        provider.generate(prompt, options),
        new Promise<string>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`AI provider ${provider.name} timed out after ${this.timeoutMs}ms`));
          }, this.timeoutMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  async generate(prompt: string, options?: GenerateOptions): Promise<AIResponse> {
    let lastError: Error | null = null;

    for (const provider of this.providers) {
      try {
        console.debug(`[AIAdapter] Attempting provider: ${provider.name}`);
        const startTime = performance.now();
        const text = await this.generateWithTimeout(provider, prompt, options);
        const durationMs = Math.round(performance.now() - startTime);

        console.info(`[AIAdapter] Success | provider=${provider.name} textLength=${text.length} durationMs=${durationMs}`);
        return { text, provider: provider.name, durationMs };
      } catch (error: any) {
        console.warn(`[AIAdapter] Provider ${provider.name} failed, trying fallback. Error: ${error.message}`);
        lastError = error;
      }
    }

    const errorMessage = `All AI providers failed. Last error: ${lastError?.message}`;
    console.error(`[AIAdapter] ${errorMessage}`);
    throw new Error(errorMessage);
  }
}

let aiAdapterInstance: AIAdapter | null = null;

export function getAIAdapter(): AIAdapter {
  if (!aiAdapterInstance) {
    aiAdapterInstance = new AIAdapter();
  }

  return aiAdapterInstance;
}

export const aiAdapter = {
  generate: (prompt: string, options?: GenerateOptions) => getAIAdapter().generate(prompt, options),
} as AIAdapter;
