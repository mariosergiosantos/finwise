import { env } from '../config/env';
import { geminiModel } from './gemini';
import { lmstudioClient } from './lmstudio';
import { openrouterClient } from './openrouter';
import { anthropicClient } from './anthropic';
import { geminiChatClient } from './gemini';
import { promptedChat } from './ai-chat/prompted-tools';
import type { ChatRequest, ChatTurn, ToolMode } from './ai-chat/types';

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
  /** Suporte a chat com ferramentas; ausente ou `none` = fora do loop de tool calling. */
  readonly toolMode?: ToolMode;
  chat?(request: ChatRequest): Promise<ChatTurn>;
}

type AIProviderName = AIProvider['name'];

class GeminiProvider implements AIProvider {
  name = 'gemini' as const;
  readonly toolMode = 'native' as const;

  chat(request: ChatRequest): Promise<ChatTurn> {
    return geminiChatClient.chat(request);
  }

  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    const result = await geminiModel.generateContent(prompt, options);
    return result.response.text();
  }
}

class OpenRouterProvider implements AIProvider {
  name = 'openrouter' as const;
  readonly toolMode = 'native' as const;

  chat(request: ChatRequest): Promise<ChatTurn> {
    return openrouterClient.chat(request);
  }

  generate(prompt: string, options?: GenerateOptions): Promise<string> {
    return openrouterClient.generate(prompt, options);
  }
}

class AnthropicProvider implements AIProvider {
  name = 'anthropic' as const;
  readonly toolMode = 'native' as const;

  chat(request: ChatRequest): Promise<ChatTurn> {
    return anthropicClient.chat(request);
  }

  generate(prompt: string, options?: GenerateOptions): Promise<string> {
    return anthropicClient.generate(prompt, options);
  }
}

class LMStudioProvider implements AIProvider {
  name = 'lmstudio' as const;

  get toolMode(): ToolMode {
    const mode = env.LMSTUDIO_TOOL_MODE;
    return mode === 'off' ? 'none' : mode;
  }

  chat(request: ChatRequest): Promise<ChatTurn> {
    if (this.toolMode === 'native') {
      return lmstudioClient.chat(request);
    }
    return promptedChat(request, (prompt, options) => lmstudioClient.generate(prompt, options));
  }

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

export interface ChatOptions {
  /** Provedor ja escolhido neste turno: sem failover (thoughtSignature/tool_use_id sao por provedor). */
  preferredProvider?: AIProviderName;
  /** Instante (epoch ms) em que o turno inteiro deve terminar. */
  deadlineAt?: number;
}

export interface ChatResult {
  turn: ChatTurn;
  provider: AIProviderName;
  durationMs: number;
}

/** Nenhum provedor configurado suporta chat com ferramentas (ex.: so LM Studio em modo `off`). */
export class NoChatProviderError extends Error {
  constructor() {
    super('No AI provider available for tool calling chat');
    this.name = 'NoChatProviderError';
  }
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

  /** Provedores que participam do chat com ferramentas, na ordem de `AI_PROVIDERS`. */
  chatProviderNames(): AIProviderName[] {
    return this.providers.filter((p) => p.chat && p.toolMode && p.toolMode !== 'none').map((p) => p.name);
  }

  async chat(request: Omit<ChatRequest, 'timeoutMs'> & { timeoutMs?: number }, options: ChatOptions = {}): Promise<ChatResult> {
    const candidates = this.providers.filter(
      (p) => p.chat && p.toolMode && p.toolMode !== 'none' && (!options.preferredProvider || p.name === options.preferredProvider),
    );
    if (candidates.length === 0) {
      throw new NoChatProviderError();
    }

    let lastError: Error | null = null;

    for (const provider of candidates) {
      const remaining = options.deadlineAt === undefined ? Infinity : options.deadlineAt - Date.now();
      if (remaining <= 0) {
        lastError = new Error('chat deadline exceeded');
        break;
      }
      const timeoutMs = Math.floor(Math.min(this.timeoutMs, request.timeoutMs ?? Infinity, remaining));

      try {
        const startTime = performance.now();
        const turn = await (provider.chat as NonNullable<AIProvider['chat']>)({ ...request, timeoutMs });
        const durationMs = Math.round(performance.now() - startTime);
        console.info(`[AIAdapter] Chat success | provider=${provider.name} kind=${turn.kind} durationMs=${durationMs}`);
        return { turn, provider: provider.name, durationMs };
      } catch (error: any) {
        console.warn(`[AIAdapter] Chat provider ${provider.name} failed${candidates.length > 1 ? ', trying fallback' : ''}. Error: ${error.message}`);
        lastError = error;
      }
    }

    const errorMessage = `All AI chat providers failed. Last error: ${lastError?.message}`;
    console.error(`[AIAdapter] ${errorMessage}`);
    throw new Error(errorMessage);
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
  chat: (request: Parameters<AIAdapter['chat']>[0], options?: ChatOptions) => getAIAdapter().chat(request, options),
  chatProviderNames: () => getAIAdapter().chatProviderNames(),
} as AIAdapter;
