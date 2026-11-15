import { toGeminiSchema } from './gemini-schema';
import { extractJsonObject } from './json-extract';
import { buildPromptedPrompt, promptedChat } from './prompted-tools';
import type { ChatRequest } from './types';

describe('extractJsonObject', () => {
  it('extrai JSON puro, com cerca de markdown e com texto ao redor', () => {
    expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(extractJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJsonObject('claro! {"a":{"b":2}} pronto')).toEqual({ a: { b: 2 } });
  });

  it('ignora bloco <think> e devolve undefined para lixo', () => {
    expect(extractJsonObject('<think>{"x":1}</think>{"a":1}')).toEqual({ a: 1 });
    expect(extractJsonObject('sem json')).toBeUndefined();
    expect(extractJsonObject('{quebrado')).toBeUndefined();
    expect(extractJsonObject('{nao: json}')).toBeUndefined();
  });
});

describe('toGeminiSchema', () => {
  it('remove chaves nao suportadas e recursa em properties/items', () => {
    const result = toGeminiSchema({
      $schema: 'x',
      type: 'object',
      additionalProperties: false,
      required: ['a'],
      properties: {
        a: { type: 'string', enum: ['x', 'y'], default: 'x' },
        b: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 5, additionalProperties: false } },
      },
    });
    expect(result).toEqual({
      type: 'object',
      required: ['a'],
      properties: {
        a: { type: 'string', enum: ['x', 'y'] },
        b: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 5 } },
      },
    });
  });

  it('converte anyOf com null e type em array para nullable', () => {
    expect(toGeminiSchema({ anyOf: [{ type: 'string' }, { type: 'null' }] })).toEqual({ type: 'string', nullable: true });
    expect(toGeminiSchema({ anyOf: [{ type: 'string' }] })).toEqual({ type: 'string' });
    expect(toGeminiSchema({ type: ['number', 'null'] })).toEqual({ type: 'number', nullable: true });
    expect(toGeminiSchema({ type: ['null'] })).toEqual({ type: 'string', nullable: true });
  });

  it('devolve objeto vazio para entradas invalidas', () => {
    expect(toGeminiSchema(null)).toEqual({});
    expect(toGeminiSchema([])).toEqual({});
    expect(toGeminiSchema('x')).toEqual({});
  });
});

const baseRequest: ChatRequest = {
  system: 'Voce e um assistente.',
  messages: [
    { role: 'user', content: 'quanto gastei?' },
    { role: 'assistant', content: 'vou consultar', toolCalls: [{ id: '1', name: 'aggregate', args: { p: 1 } }] },
    { role: 'tool', toolCallId: '1', name: 'aggregate', content: '{"total":10}' },
    { role: 'tool', toolCallId: '2', name: 'aggregate', content: 'falhou', isError: true },
    { role: 'assistant', content: 'ok' },
  ],
  tools: [
    {
      name: 'aggregate',
      description: 'Agrega transacoes',
      parameters: {
        type: 'object',
        properties: { period: { type: 'string', enum: ['a', 'b'] }, limit: { type: 'integer' }, any: {} },
        required: ['period'],
      },
    },
    { name: 'ping', description: 'sem args', parameters: { type: 'object' } },
  ],
  maxOutputTokens: 100,
  timeoutMs: 1000,
};

describe('prompted tools', () => {
  it('monta o prompt com catalogo compacto, protocolo e transcript', () => {
    const prompt = buildPromptedPrompt(baseRequest);
    expect(prompt).toContain('- aggregate { period: a|b, limit?: integer, any?: any } — Agrega transacoes');
    expect(prompt).toContain('- ping {} — sem args');
    expect(prompt).toContain('Usuario: quanto gastei?');
    expect(prompt).toContain('[chamou aggregate com {"p":1}]');
    expect(prompt).toContain('Resultado da ferramenta aggregate: {"total":10}');
    expect(prompt).toContain('Resultado da ferramenta aggregate (erro): falhou');
  });

  it('sem ferramentas so permite resposta final', () => {
    const prompt = buildPromptedPrompt({ ...baseRequest, tools: [] });
    expect(prompt).toContain('{"action":"final"');
    expect(prompt).not.toContain('FERRAMENTAS DISPONIVEIS');
  });

  it('devolve tool_calls para action call (args ausente vira {})', async () => {
    const generate = jest.fn().mockResolvedValue('{"action":"call","tool":"ping"}');
    const turn = await promptedChat(baseRequest, generate);
    expect(turn).toEqual({ kind: 'tool_calls', calls: [{ id: 'prompted_5', name: 'ping', args: {} }] });
    expect(generate).toHaveBeenCalledWith(expect.any(String), { format: 'json', temperature: 0.1, timeoutMs: 1000 });
  });

  it('devolve final e respeita temperature informada', async () => {
    const generate = jest.fn().mockResolvedValue('{"action":"final","answer":"R$ 10"}');
    await expect(promptedChat({ ...baseRequest, temperature: 0 }, generate)).resolves.toEqual({ kind: 'final', text: 'R$ 10' });
    expect(generate.mock.calls[0][1].temperature).toBe(0);
  });

  it('repara uma vez e desiste na segunda resposta invalida', async () => {
    const repaired = jest.fn().mockResolvedValueOnce('lixo').mockResolvedValueOnce('{"action":"final","answer":"ok"}');
    await expect(promptedChat(baseRequest, repaired)).resolves.toEqual({ kind: 'final', text: 'ok' });
    expect(repaired.mock.calls[1][0]).toContain('resposta anterior era invalida');

    const broken = jest.fn().mockResolvedValue('{"action":"voar"}');
    await expect(promptedChat(baseRequest, broken)).rejects.toThrow('invalid prompted tool response');
    expect(broken).toHaveBeenCalledTimes(2);
  });
});
