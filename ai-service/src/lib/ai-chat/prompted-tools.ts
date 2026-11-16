import { z } from 'zod';

import { extractJsonObject } from './json-extract';
import type { ChatMessage, ChatRequest, ChatTurn, ToolDefinition } from './types';

/**
 * Emulacao de tool calling para modelos locais fracos (LM Studio): o modelo recebe o
 * catalogo e um protocolo JSON ("call" ou "final"), uma ferramenta por passo. A saida e
 * nao confiavel: extraida defensivamente e validada com Zod, com UM reparo antes de desistir.
 */
const promptedSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('call'), tool: z.string().min(1), args: z.unknown().optional() }),
  z.object({ action: z.literal('final'), answer: z.string().min(1) }),
]);

type GenerateFn = (prompt: string, options: { format: 'json'; temperature: number; timeoutMs: number }) => Promise<string>;

function describeParameters(parameters: Record<string, unknown>): string {
  const properties = (parameters.properties ?? {}) as Record<string, { type?: unknown; enum?: unknown[]; description?: string }>;
  const required = new Set(Array.isArray(parameters.required) ? (parameters.required as string[]) : []);
  const entries = Object.entries(properties).map(([name, spec]) => {
    const type = Array.isArray(spec.enum) ? spec.enum.map(String).join('|') : String(spec.type ?? 'any');
    return `${name}${required.has(name) ? '' : '?'}: ${type}`;
  });
  return entries.length > 0 ? `{ ${entries.join(', ')} }` : '{}';
}

function describeTools(tools: ToolDefinition[]): string {
  return tools.map((tool) => `- ${tool.name} ${describeParameters(tool.parameters)} — ${tool.description}`).join('\n');
}

function renderTranscript(messages: ChatMessage[]): string {
  return messages
    .map((message) => {
      if (message.role === 'user') return `Usuario: ${message.content}`;
      if (message.role === 'assistant') {
        const calls = (message.toolCalls ?? []).map((call) => `[chamou ${call.name} com ${JSON.stringify(call.args)}]`).join(' ');
        return `Assistente: ${[message.content, calls].filter(Boolean).join(' ')}`;
      }
      return `Resultado da ferramenta ${message.name}${message.isError ? ' (erro)' : ''}: ${message.content}`;
    })
    .join('\n');
}

export function buildPromptedPrompt(request: ChatRequest): string {
  const protocol =
    request.tools.length > 0
      ? [
          'FERRAMENTAS DISPONIVEIS:',
          describeTools(request.tools),
          '',
          'PROTOCOLO: responda SOMENTE com um objeto JSON, sem markdown, em UM destes formatos:',
          '{"action":"call","tool":"<nome>","args":{...}}  (para consultar dados; uma ferramenta por vez)',
          '{"action":"final","answer":"<resposta ao usuario>"}  (quando ja tiver os dados necessarios)',
          'Nunca invente numeros: use apenas valores devolvidos pelas ferramentas.',
        ]
      : ['PROTOCOLO: responda SOMENTE com {"action":"final","answer":"<resposta ao usuario>"}.'];

  return [request.system, '', ...protocol, '', 'CONVERSA:', renderTranscript(request.messages), '', 'Sua resposta (JSON):'].join('\n');
}

export async function promptedChat(request: ChatRequest, generate: GenerateFn): Promise<ChatTurn> {
  const options = { format: 'json' as const, temperature: request.temperature ?? 0.1, timeoutMs: request.timeoutMs };
  const prompt = buildPromptedPrompt(request);

  let raw = await generate(prompt, options);
  let parsed = promptedSchema.safeParse(extractJsonObject(raw));

  if (!parsed.success) {
    raw = await generate(
      `${prompt}\n\nSua resposta anterior era invalida. Responda SOMENTE com JSON no formato do PROTOCOLO.`,
      options,
    );
    parsed = promptedSchema.safeParse(extractJsonObject(raw));
  }

  if (!parsed.success) {
    throw new Error('invalid prompted tool response');
  }

  if (parsed.data.action === 'final') {
    return { kind: 'final', text: parsed.data.answer };
  }

  return {
    kind: 'tool_calls',
    calls: [{ id: `prompted_${request.messages.length}`, name: parsed.data.tool, args: parsed.data.args ?? {} }],
  };
}
