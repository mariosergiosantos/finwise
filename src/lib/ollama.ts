import { Ollama } from "ollama";

const ollamaHost = process.env.OLLAMA_HOST || "http://localhost:11434";

const baseClient = new Ollama({
  host: ollamaHost,
});

export const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3";
let logger: any = null;

function getLogger() {
  if (!logger) {
    try {
      const { createServiceLogger } = require('./logger-instance');
      logger = createServiceLogger('Ollama');
    } catch {
      return null;
    }
  }
  return logger;
}

/**
 * Wrapper com logging e error handling para Ollama API
 */
export const ollamaClient = {
  async generate(options: any) {
    const { model = OLLAMA_MODEL, prompt } = options;
    try {
      getLogger()?.debug({ model, promptLength: prompt?.length || 0 }, 'Calling Ollama API');
      const startTime = performance.now();
      const result = await baseClient.generate({ ...options, model, stream: false } as any);
      const durationMs = Math.round(performance.now() - startTime);
      const responseText = typeof (result as any).response === 'string' ? (result as any).response : '';
      getLogger()?.info(
        { model, responseLength: responseText.length, durationMs },
        'Ollama API call successful'
      );
      return result;
    } catch (error: any) {
      getLogger()?.error(
        {
          error: error.message,
          model,
          host: ollamaHost,
        },
        'Ollama API call failed'
      );
      throw error;
    }
  },
};
