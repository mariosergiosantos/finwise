import { GoogleGenerativeAI } from '@google/generative-ai';

const apiKey = process.env.GEMINI_API_KEY || '';
export const genAI = new GoogleGenerativeAI(apiKey);

const baseModel = genAI.getGenerativeModel({ model: 'gemini-flash-lite-latest' });

export const geminiModel = {
  async generateContent(prompt: string) {
    try {
      const startTime = performance.now();
      const result = await baseModel.generateContent(prompt);
      const durationMs = Math.round(performance.now() - startTime);
      const textLength = result.response.text().length;

      console.debug(`[Gemini] call successful | textLength=${textLength} durationMs=${durationMs}`);
      return result;
    } catch (error: any) {
      console.error(`[Gemini] call failed: ${error.message}`);
      throw error;
    }
  },
};
