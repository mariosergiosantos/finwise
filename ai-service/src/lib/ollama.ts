import { Ollama } from 'ollama';

const ollamaHost = process.env.OLLAMA_HOST || 'http://localhost:11434';

const baseClient = new Ollama({ host: ollamaHost });

export const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3';

export const ollamaClient = {
  async generate(options: any) {
    const { model = OLLAMA_MODEL, prompt } = options;

    try {
      const startTime = performance.now();
      const result = await baseClient.generate({ ...options, model, stream: false } as any);
      const durationMs = Math.round(performance.now() - startTime);
      const responseText = typeof (result as any).response === 'string' ? (result as any).response : '';

      console.debug(`[Ollama] call successful | model=${model} responseLength=${responseText.length} durationMs=${durationMs}`);
      return result;
    } catch (error: any) {
      console.error(`[Ollama] call failed: ${error.message} | model=${model} host=${ollamaHost}`);
      throw error;
    }
  },
};
