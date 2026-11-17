import { anthropicClient } from './anthropic';
import { lmstudioClient } from './lmstudio';
import { createOpenAICompatibleClient } from './openai-compatible';
import { openrouterClient } from './openrouter';

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(console, 'debug').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

const jsonResponse = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });

describe('openrouterClient', () => {
  it('envia response_format json e devolve o conteúdo', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: '{"a":1}' } }] }));
    await expect(openrouterClient.generate('p', { format: 'json' })).resolves.toBe('{"a":1}');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/chat\/completions$/);
    expect(JSON.parse(init.body).response_format).toEqual({ type: 'json_object' });
  });

  it('falha em HTTP de erro e em resposta vazia', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'no credits' } }, false, 402));
    await expect(openrouterClient.generate('p')).rejects.toThrow('HTTP 402: no credits');
    fetchMock.mockResolvedValueOnce(jsonResponse({ choices: [] }));
    await expect(openrouterClient.generate('p')).rejects.toThrow('empty response');
  });
});

describe('lmstudioClient', () => {
  it('chama /v1/chat/completions do LM Studio sem response_format e pede JSON via system', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: '{"a":1}' } }] }));
    await expect(lmstudioClient.generate('p', { format: 'json' })).resolves.toBe('{"a":1}');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:1234/v1/chat/completions');
    const body = JSON.parse(init.body);
    expect(body.model).toBe('qwen/qwen3.5-9b');
    expect(body.response_format).toBeUndefined();
    expect(body.messages).toEqual([
      { role: 'system', content: expect.any(String) },
      { role: 'user', content: 'p' },
    ]);
    expect(init.headers.Authorization).toBeUndefined();
  });

  it('sem format json envia so a mensagem do usuario', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await lmstudioClient.generate('p');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).messages).toEqual([{ role: 'user', content: 'p' }]);
  });

  it('repassa temperature quando informada e omite quando ausente', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await lmstudioClient.generate('p', { format: 'json', temperature: 0 });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).temperature).toBe(0);
    await lmstudioClient.generate('p');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).not.toHaveProperty('temperature');
  });
});

describe('reasoning_effort (modelos locais que raciocinam)', () => {
  const make = (reasoningEffort?: 'none' | 'low' | 'medium' | 'high') =>
    createOpenAICompatibleClient({ name: 'Local', baseUrl: 'http://local:1234/v1', model: 'm', jsonMode: 'system_prompt', reasoningEffort });
  const request = { system: 's', messages: [{ role: 'user' as const, content: 'oi' }], tools: [], maxOutputTokens: 50, timeoutMs: 1000 };

  it('envia reasoning_effort na geração e no chat quando configurado', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    const client = make('none');

    await client.generate('p');
    await client.chat(request as never);

    expect(JSON.parse(fetchMock.mock.calls[0][1].body).reasoning_effort).toBe('none');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).reasoning_effort).toBe('none');
  });

  it('não envia o campo quando não configurado (padrão)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    const client = make();

    await client.generate('p');
    await client.chat(request as never);

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty('reasoning_effort');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).not.toHaveProperty('reasoning_effort');
  });
});

describe('createOpenAICompatibleClient', () => {
  const client = createOpenAICompatibleClient({
    name: 'Test',
    baseUrl: 'http://local:1234/v1/',
    apiKey: 'k',
    model: 'm',
    jsonMode: 'system_prompt',
  });

  it('normaliza a barra final da URL e envia Bearer quando ha apiKey', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await client.generate('p');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://local:1234/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer k');
  });

  it('remove blocos <think> de modelos de raciocinio (Qwen3)', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: '<think>\nvou pensar\n</think>\n\n{"a":1}' } }] }),
    );
    await expect(client.generate('p', { format: 'json' })).resolves.toBe('{"a":1}');
  });

  it('trata resposta so com raciocinio (think sem fechamento) como vazia', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ choices: [{ message: { content: '<think>cortado' } }] }));
    await expect(client.generate('p')).rejects.toThrow('empty response');
  });

  it('aceita erro como string e corpo nao JSON', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'No models loaded' }, false, 400));
    await expect(client.generate('p')).rejects.toThrow('HTTP 400: No models loaded');
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('not json');
      },
    });
    await expect(client.generate('p')).rejects.toThrow('HTTP 502: unknown error');
    fetchMock.mockResolvedValueOnce(jsonResponse({}, false, 500));
    await expect(client.generate('p')).rejects.toThrow('HTTP 500: unknown error');
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: {} }, false, 500));
    await expect(client.generate('p')).rejects.toThrow('HTTP 500: unknown error');
  });
});

describe('anthropicClient', () => {
  it('junta os blocos de texto e usa system para JSON', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ content: [{ type: 'text', text: '{"a"' }, { type: 'text', text: ':1}' }] }),
    );
    await expect(anthropicClient.generate('p', { format: 'json' })).resolves.toBe('{"a":1}');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/v1\/messages$/);
    expect(init.headers['anthropic-version']).toBe('2023-06-01');
    expect(JSON.parse(init.body).system).toEqual(expect.any(String));
  });

  it('falha em HTTP de erro e em resposta sem texto', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'bad key' } }, false, 401));
    await expect(anthropicClient.generate('p')).rejects.toThrow('HTTP 401: bad key');
    fetchMock.mockResolvedValueOnce(jsonResponse({ content: [] }));
    await expect(anthropicClient.generate('p')).rejects.toThrow('empty response');
  });
});
