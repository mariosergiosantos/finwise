import { GoogleGenerativeAI } from '@google/generative-ai';

import { env } from '../config/env';

export const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY ?? '');

const baseModel = genAI.getGenerativeModel({ model: env.GEMINI_MODEL });

export const geminiModel = {
  async generateContent(prompt: string, options?: { format?: 'json'; temperature?: number }) {
    try {
      const startTime = performance.now();
      const generationConfig = {
        ...(options?.format === 'json' ? { responseMimeType: 'application/json' } : {}),
        ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
      };
      const result = await baseModel.generateContent(
        Object.keys(generationConfig).length > 0 ? { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig } : prompt,
      );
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
