import { anthropicClient, toAnthropicMessages } from '../anthropic';
import { geminiChatClient, toGeminiContents } from '../gemini';
import { lmstudioClient } from '../lmstudio';
import { parseTextToolCalls, toOpenAIMessages } from '../openai-compatible';
import { openrouterClient } from '../openrouter';
import type { ChatMessage, ChatRequest } from './types';

const fetchMock = jest.fn();
const jsonResponse = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(console, 'debug').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const history: ChatMessage[] = [
  { role: 'user', content: 'gastos?' },
  { role: 'assistant', content: 'consultando', toolCalls: [{ id: 'c1', name: 'agg', args: { a: 1 } }, { id: 'c2', name: 'cats', args: undefined }] },
  { role: 'tool', toolCallId: 'c1', name: 'agg', content: '{"total":5}' },
  { role: 'tool', toolCallId: 'c2', name: 'cats', content: 'erro', isError: true },
];

const request: ChatRequest = {
  system: 'sys',
  messages: history,
  tools: [{ name: 'agg', description: 'd', parameters: { type: 'object', properties: {}, additionalProperties: false } }],
  maxOutputTokens: 500,
  temperature: 0.2,
  timeoutMs: 1000,
};

describe('Anthropic chat', () => {
  it('agrupa tool_results num unico turno user e envia tools/system', () => {
    const messages = toAnthropicMessages([...history, { role: 'assistant', content: '' }, { role: 'assistant', content: 'fim' }]);
    expect(messages[1]).toEqual({
      role: 'assistant',
      content: [
        { type: 'text', text: 'consultando' },
        { type: 'tool_use', id: 'c1', name: 'agg', input: { a: 1 } },
        { type: 'tool_use', id: 'c2', name: 'cats', input: {} },
      ],
    });
    expect(messages[2]).toEqual({
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'c1', content: '{"total":5}' },
        { type: 'tool_result', tool_use_id: 'c2', content: 'erro', is_error: true },
      ],
    });
    expect(messages[3]).toEqual({ role: 'assistant', content: '' });
  });

  it('devolve tool_calls com usage', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 't1', name: 'agg', input: { x: 1 } }],
        usage: { input_tokens: 10, output_tokens: 5 },
      }),
    );
    const turn = await anthropicClient.chat(request);
    expect(turn).toEqual({
      kind: 'tool_calls',
      calls: [{ id: 't1', name: 'agg', args: { x: 1 } }],
      text: 'ok',
      usage: { promptTokens: 10, completionTokens: 5 },
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.system).toBe('sys');
    expect(body.temperature).toBe(0.2);
    expect(body.tools[0]).toMatchObject({ name: 'agg', input_schema: expect.any(Object) });
  });

  it('devolve final, omite tools/temperature quando ausentes e falha em erro/vazio', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ content: [{ type: 'text', text: 'resposta' }] }));
    await expect(anthropicClient.chat({ ...request, tools: [], temperature: undefined })).resolves.toMatchObject({ kind: 'final', text: 'resposta' });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.tools).toBeUndefined();
    expect(body).not.toHaveProperty('temperature');

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'overloaded' } }, false, 529));
    await expect(anthropicClient.chat(request)).rejects.toThrow('HTTP 529: overloaded');
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => { throw new Error('x'); } });
    await expect(anthropicClient.chat(request)).rejects.toThrow('HTTP 500: unknown error');
    fetchMock.mockResolvedValueOnce(jsonResponse({ content: [] }));
    await expect(anthropicClient.chat(request)).rejects.toThrow('empty response');
  });
});

describe('OpenAI-compatible chat', () => {
  it('converte o historico para o formato OpenAI', () => {
    const messages = toOpenAIMessages('sys', [...history, { role: 'assistant', content: '' }]);
    expect(messages[0]).toEqual({ role: 'system', content: 'sys' });
    expect(messages[2]).toMatchObject({
      role: 'assistant',
      content: 'consultando',
      tool_calls: [
        { id: 'c1', type: 'function', function: { name: 'agg', arguments: '{"a":1}' } },
        { id: 'c2', type: 'function', function: { name: 'cats', arguments: '{}' } },
      ],
    });
    expect(messages[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{"total":5}' });
    expect(messages[5]).toEqual({ role: 'assistant', content: null });
  });

  it('parseia tool_calls nativos (arguments invalidos viram {})', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        choices: [
          {
            message: {
              content: '<think>hmm</think>',
              tool_calls: [
                { id: 'a', function: { name: 'agg', arguments: '{"p":"x"}' } },
                { function: { name: 'cats', arguments: '{quebrado' } },
                { function: { name: 'objeto', arguments: { ja: 'objeto' } } },
                { function: {} },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 7, completion_tokens: 3 },
      }),
    );
    const turn = await openrouterClient.chat(request);
    expect(turn).toEqual({
      kind: 'tool_calls',
      calls: [
        { id: 'a', name: 'agg', args: { p: 'x' } },
        { id: 'call_1', name: 'cats', args: {} },
        { id: 'call_2', name: 'objeto', args: { ja: 'objeto' } },
      ],
      text: undefined,
      usage: { promptTokens: 7, completionTokens: 3 },
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.tool_choice).toBe('auto');
    expect(body.tools[0].function.name).toBe('agg');
    expect(body.max_tokens).toBe(500);
  });

  it('usa o fallback <tool_call> no texto e preserva o texto visivel', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: 'vou ver <tool_call>{"name":"agg","arguments":{"a":2}}</tool_call>' } }] }),
    );
    const turn = await lmstudioClient.chat(request);
    expect(turn).toMatchObject({ kind: 'tool_calls', calls: [{ name: 'agg', args: { a: 2 } }], text: 'vou ver' });
    expect(parseTextToolCalls('<tool_call>{"semnome":1}</tool_call><tool_call>lixo</tool_call>')).toEqual([]);
    expect(parseTextToolCalls('<tool_call>{"name":"x"}</tool_call>')).toEqual([{ id: 'text_call_0', name: 'x', args: {} }]);
  });

  it('devolve final e falha em erro/vazio; sem tools/temperature omite os campos', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: 'oi' } }] }));
    await expect(lmstudioClient.chat({ ...request, tools: [], temperature: undefined })).resolves.toMatchObject({ kind: 'final', text: 'oi' });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.tools).toBeUndefined();
    expect(body).not.toHaveProperty('temperature');

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'sem creditos' }, false, 402));
    await expect(openrouterClient.chat(request)).rejects.toThrow('HTTP 402: sem creditos');
    fetchMock.mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: null } }] }));
    await expect(openrouterClient.chat(request)).rejects.toThrow('empty response');
  });
});

describe('Gemini chat', () => {
  it('converte historico, agrupa functionResponse e reusa providerRaw', () => {
    const raw = [{ functionCall: { name: 'agg', args: {} }, thoughtSignature: 'sig' }];
    const contents = toGeminiContents([
      ...history.slice(0, 1),
      { role: 'assistant', content: 'x', toolCalls: [{ id: 'c1', name: 'agg', args: {} }], providerRaw: raw },
      history[2],
      history[3],
      { role: 'assistant', content: '' },
      { role: 'assistant', content: 'a', toolCalls: [{ id: 'c9', name: 'cats', args: undefined }] },
    ]);
    expect(contents[1]).toEqual({ role: 'model', parts: raw });
    expect(contents[2]).toEqual({
      role: 'user',
      parts: [
        { functionResponse: { name: 'agg', response: { content: { total: 5 } } } },
        { functionResponse: { name: 'cats', response: { content: 'erro', error: true } } },
      ],
    });
    expect(contents[3]).toEqual({ role: 'model', parts: [{ text: '' }] });
    expect(contents[4]).toEqual({ role: 'model', parts: [{ text: 'a' }, { functionCall: { name: 'cats', args: {} } }] });
  });

  it('devolve tool_calls com providerRaw e usage', async () => {
    const parts = [{ text: 'ok' }, { functionCall: { name: 'agg', args: { a: 1 } }, thoughtSignature: 's' }];
    fetchMock.mockResolvedValue(
      jsonResponse({ candidates: [{ content: { parts } }], usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2 } }),
    );
    const turn = await geminiChatClient.chat(request);
    expect(turn).toEqual({
      kind: 'tool_calls',
      calls: [{ id: 'call_0', name: 'agg', args: { a: 1 } }],
      text: 'ok',
      usage: { promptTokens: 4, completionTokens: 2 },
      providerRaw: parts,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain(':generateContent');
    expect(init.headers['x-goog-api-key']).toBeDefined();
    const body = JSON.parse(init.body);
    expect(body.systemInstruction.parts[0].text).toBe('sys');
    expect(body.tools[0].functionDeclarations[0].parameters).toEqual({ type: 'object', properties: {} });
    expect(body.generationConfig).toEqual({ maxOutputTokens: 500, temperature: 0.2 });
  });

  it('devolve final e falha em erro/vazio; sem tools/temperature omite os campos', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ candidates: [{ content: { parts: [{ text: 'resp' }] } }] }));
    await expect(geminiChatClient.chat({ ...request, tools: [], temperature: undefined })).resolves.toMatchObject({ kind: 'final', text: 'resp' });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.tools).toBeUndefined();
    expect(body.generationConfig).toEqual({ maxOutputTokens: 500 });

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'quota' } }, false, 429));
    await expect(geminiChatClient.chat(request)).rejects.toThrow('HTTP 429: quota');
    fetchMock.mockResolvedValueOnce(jsonResponse({}));
    await expect(geminiChatClient.chat(request)).rejects.toThrow('empty response');
  });
});
