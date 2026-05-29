const geminiGenerate = jest.fn();
jest.mock('./gemini', () => ({
  geminiModel: { generateContent: (...a: unknown[]) => geminiGenerate(...a) },
}));

const ollamaGenerate = jest.fn();
jest.mock('./ollama', () => ({
  ollamaClient: { generate: (...a: unknown[]) => ollamaGenerate(...a) },
  OLLAMA_MODEL: 'llama3',
}));

jest.mock('./logger.decorator', () => ({
  Logged: () => (ctor: any) =>
    class extends ctor {
      constructor(...args: any[]) {
        super(...args);
        (this as any).logger = { debug() {}, info() {}, warn() {}, error() {} };
      }
    },
}));

import { AIAdapter, getAIAdapter, aiAdapter } from './ai-adapter';

beforeEach(() => {
  jest.clearAllMocks();
  process.env.AI_PROVIDERS = 'gemini,ollama';
});

describe('AIAdapter.generate', () => {
  it('retorna conteúdo do primeiro provider (gemini) em caso de sucesso', async () => {
    geminiGenerate.mockResolvedValue({ response: { text: () => 'resposta gemini' } });
    const adapter = new AIAdapter();
    const result = await adapter.generate('prompt');
    expect(result).toMatchObject({ text: 'resposta gemini', provider: 'gemini' });
    expect(typeof result.durationMs).toBe('number');
    expect(ollamaGenerate).not.toHaveBeenCalled();
  });

  it('faz fallback para ollama quando gemini falha', async () => {
    geminiGenerate.mockRejectedValue(new Error('gemini down'));
    ollamaGenerate.mockResolvedValue({ response: 'resposta ollama' });
    const adapter = new AIAdapter();
    const result = await adapter.generate('prompt', { format: 'json' });
    expect(result).toMatchObject({ text: 'resposta ollama', provider: 'ollama' });
  });

  it('lança erro quando todos os providers falham', async () => {
    geminiGenerate.mockRejectedValue(new Error('g'));
    ollamaGenerate.mockRejectedValue(new Error('o'));
    const adapter = new AIAdapter();
    await expect(adapter.generate('prompt')).rejects.toThrow('All AI providers failed');
  });
});

describe('OllamaProvider response handling', () => {
  it('converte resposta sem campo "response" para string', async () => {
    geminiGenerate.mockRejectedValue(new Error('g'));
    ollamaGenerate.mockResolvedValue('texto-puro');
    const adapter = new AIAdapter();
    const result = await adapter.generate('prompt');
    expect(result.text).toBe('texto-puro');
  });
});

describe('resolveProviders', () => {
  it('usa defaults quando AI_PROVIDERS vazio', async () => {
    process.env.AI_PROVIDERS = '';
    geminiGenerate.mockResolvedValue({ response: { text: () => 'ok' } });
    const adapter = new AIAdapter();
    const result = await adapter.generate('p');
    expect(result.provider).toBe('gemini');
  });

  it('ignora providers inválidos e mantém apenas os conhecidos', async () => {
    process.env.AI_PROVIDERS = 'gemini,invalido';
    geminiGenerate.mockResolvedValue({ response: { text: () => 'ok' } });
    const adapter = new AIAdapter();
    await adapter.generate('p');
    expect(geminiGenerate).toHaveBeenCalled();
  });
});

describe('getAIAdapter / aiAdapter', () => {
  it('getAIAdapter retorna singleton', () => {
    expect(getAIAdapter()).toBe(getAIAdapter());
  });

  it('aiAdapter.generate delega ao singleton', async () => {
    geminiGenerate.mockResolvedValue({ response: { text: () => 'via-proxy' } });
    const result = await aiAdapter.generate('p');
    expect(result.text).toBe('via-proxy');
  });
});
