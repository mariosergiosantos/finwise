import { anthropicClient } from './anthropic';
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
