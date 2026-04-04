import { geminiModel } from './gemini';
import { ollamaClient, OLLAMA_MODEL } from './ollama';

export interface AIResponse {
  text: string;
  provider: 'gemini' | 'ollama';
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
      prompt: prompt,
      stream: false,
      format: options?.format,
    });

    return response.response;
  }
}

export class AIAdapter {
  private providers: AIProvider[];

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
        console.log(`[AIAdapter] Tentando gerar conteúdo com: ${provider.name}`);
        const text = await provider.generate(prompt, options);
        return { text, provider: provider.name };
      } catch (error: any) {

        console.error(`[AIAdapter] Erro no provedor ${provider.name}:`, error.message);
        lastError = error;
        // Continua para o próximo provedor (fallback)
      }
    }

    throw new Error(`[AIAdapter] Todos os provedores falharam. Último erro: ${lastError?.message}`);
  }
}

export const aiAdapter = new AIAdapter();
