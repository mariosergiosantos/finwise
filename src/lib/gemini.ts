import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = process.env.GEMINI_API_KEY || "";
export const genAI = new GoogleGenerativeAI(apiKey);

const baseModel = genAI.getGenerativeModel({ model: "gemini-flash-lite-latest" });
let logger: any = null;

function getLogger() {
  if (!logger) {
    try {
      const { createServiceLogger } = require('./logger-instance');
      logger = createServiceLogger('Gemini');
    } catch {
      return null;
    }
  }
  return logger;
}

/**
 * Wrapper com logging e error handling para Gemini API
 */
export const geminiModel = {
  async generateContent(prompt: string) {
    try {
      getLogger()?.debug({ promptLength: prompt.length }, 'Calling Gemini API');
      const startTime = performance.now();
      const result = await baseModel.generateContent(prompt);
      const durationMs = Math.round(performance.now() - startTime);
      const textLength = result.response.text().length;
      getLogger()?.info(
        { 
          textLength, 
          durationMs,
          finishReason: result.response.candidates?.[0]?.finishReason 
        },
        'Gemini API call successful'
      );
      return result;
    } catch (error: any) {
      getLogger()?.error(
        {
          error: error.message,
          status: error.status,
          code: error.code,
        },
        'Gemini API call failed'
      );
      throw error;
    }
  },
};
