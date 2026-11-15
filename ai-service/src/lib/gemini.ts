import { GoogleGenerativeAI } from '@google/generative-ai';

import { env } from '../config/env';
import { toGeminiSchema } from './ai-chat/gemini-schema';
import type { ChatMessage, ChatRequest, ChatTurn, ToolCall } from './ai-chat/types';

export const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY ?? '');

const baseModel = genAI.getGenerativeModel({ model: env.GEMINI_MODEL });

interface GeminiPart {
  text?: string;
  functionCall?: { name?: string; args?: unknown };
  functionResponse?: { name: string; response: unknown };
  [key: string]: unknown;
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  error?: { message?: string };
}

function parseToolResponse(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    return content;
  }
}

/**
 * Converte o historico canonico para o formato do Gemini. O turno do modelo reusa as
 * `parts` originais (`providerRaw`) quando existem: modelos recentes exigem o
 * `thoughtSignature` de volta, e o SDK antigo o descartaria — por isso o chat usa REST.
 * Resultados de ferramenta consecutivos viram UM turno `user` com varios `functionResponse`.
 */
export function toGeminiContents(messages: ChatMessage[]): GeminiContent[] {
  const result: GeminiContent[] = [];

  for (const message of messages) {
    if (message.role === 'user') {
      result.push({ role: 'user', parts: [{ text: message.content }] });
    } else if (message.role === 'assistant') {
      const raw = Array.isArray(message.providerRaw) ? (message.providerRaw as GeminiPart[]) : undefined;
      const parts: GeminiPart[] =
        raw ??
        [
          ...(message.content ? [{ text: message.content }] : []),
          ...(message.toolCalls ?? []).map((call) => ({ functionCall: { name: call.name, args: call.args ?? {} } })),
        ];
      result.push({ role: 'model', parts: parts.length > 0 ? parts : [{ text: '' }] });
    } else {
      const part: GeminiPart = {
        functionResponse: {
          name: message.name,
          response: { content: parseToolResponse(message.content), ...(message.isError ? { error: true } : {}) },
        },
      };
      const last = result[result.length - 1];
      if (last && last.role === 'user' && last.parts.every((p) => p.functionResponse)) {
        last.parts.push(part);
      } else {
        result.push({ role: 'user', parts: [part] });
      }
    }
  }

  return result;
}

export const geminiChatClient = {
  async chat(request: ChatRequest): Promise<ChatTurn> {
    const model = env.GEMINI_MODEL;

    try {
      const startTime = performance.now();
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': env.GEMINI_API_KEY ?? '', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.system }] },
          contents: toGeminiContents(request.messages),
          ...(request.tools.length > 0
            ? {
                tools: [
                  {
                    functionDeclarations: request.tools.map((tool) => ({
                      name: tool.name,
                      description: tool.description,
                      parameters: toGeminiSchema(tool.parameters),
                    })),
                  },
                ],
              }
            : {}),
          generationConfig: {
            maxOutputTokens: request.maxOutputTokens,
            ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
          },
        }),
        signal: AbortSignal.timeout(request.timeoutMs),
      });

      const body = (await response.json().catch(() => undefined)) as GeminiResponse | undefined;
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${body?.error?.message ?? 'unknown error'}`);
      }

      const parts = body?.candidates?.[0]?.content?.parts ?? [];
      const text = parts
        .filter((part) => typeof part.text === 'string')
        .map((part) => part.text)
        .join('');
      const calls: ToolCall[] = parts
        .filter((part) => typeof part.functionCall?.name === 'string')
        .map((part, index) => ({ id: `call_${index}`, name: part.functionCall?.name as string, args: part.functionCall?.args ?? {} }));
      const usage = {
        promptTokens: body?.usageMetadata?.promptTokenCount,
        completionTokens: body?.usageMetadata?.candidatesTokenCount,
      };

      const durationMs = Math.round(performance.now() - startTime);
      console.debug(`[Gemini] chat successful | model=${model} toolCalls=${calls.length} durationMs=${durationMs}`);

      if (calls.length > 0) {
        return { kind: 'tool_calls', calls, text: text || undefined, usage, providerRaw: parts };
      }
      if (text.length === 0) {
        throw new Error('empty response');
      }
      return { kind: 'final', text, usage };
    } catch (error: any) {
      console.error(`[Gemini] chat failed: ${error.message} | model=${model}`);
      throw error;
    }
  },
};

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
