const geminiGenerate = jest.fn();
jest.mock('./gemini', () => ({
  geminiModel: { generateContent: (...a: unknown[]) => geminiGenerate(...a) },
}));

const ollamaGenerate = jest.fn();
jest.mock('./ollama', () => ({
  ollamaClient: { generate: (...a: unknown[]) => ollamaGenerate(...a) },
  OLLAMA_MODEL: 'llama3',
}));

import { AIAdapter, getAIAdapter, aiAdapter } from './ai-adapter';

beforeEach(() => {
  jest.clearAllMocks();
  process.env.AI_PROVIDERS = 'gemini,ollama';
});

describe('AIAdapter.generate', () => {
  it('retorna conteúdo do gemini em caso de sucesso', async () => {
    geminiGenerate.mockResolvedValue({ response: { text: () => 'ok gemini' } });
    const result = await new AIAdapter().generate('p');
    expect(result).toMatchObject({ text: 'ok gemini', provider: 'gemini' });
    expect(ollamaGenerate).not.toHaveBeenCalled();
  });

  it('faz fallback para ollama quando gemini falha', async () => {
    geminiGenerate.mockRejectedValue(new Error('gemini down'));
    ollamaGenerate.mockResolvedValue({ response: 'ok ollama' });
    const result = await new AIAdapter().generate('p', { format: 'json' });
    expect(result).toMatchObject({ text: 'ok ollama', provider: 'ollama' });
  });

  it('converte resposta ollama sem campo response para string', async () => {
    geminiGenerate.mockRejectedValue(new Error('g'));
    ollamaGenerate.mockResolvedValue('texto-puro');
    const result = await new AIAdapter().generate('p');
    expect(result.text).toBe('texto-puro');
  });

  it('lança erro quando todos os providers falham', async () => {
    geminiGenerate.mockRejectedValue(new Error('g'));
    ollamaGenerate.mockRejectedValue(new Error('o'));
    await expect(new AIAdapter().generate('p')).rejects.toThrow('All AI providers failed');
  });
});

describe('resolveProviders', () => {
  it('usa defaults quando AI_PROVIDERS vazio', async () => {
    process.env.AI_PROVIDERS = '';
    geminiGenerate.mockResolvedValue({ response: { text: () => 'ok' } });
    expect((await new AIAdapter().generate('p')).provider).toBe('gemini');
  });

  it('ignora providers inválidos', async () => {
    process.env.AI_PROVIDERS = 'gemini,foo';
    geminiGenerate.mockResolvedValue({ response: { text: () => 'ok' } });
    await new AIAdapter().generate('p');
    expect(geminiGenerate).toHaveBeenCalled();
  });
});

describe('getAIAdapter / aiAdapter', () => {
  it('getAIAdapter retorna singleton', () => {
    expect(getAIAdapter()).toBe(getAIAdapter());
  });

  it('aiAdapter.generate delega ao singleton', async () => {
    geminiGenerate.mockResolvedValue({ response: { text: () => 'via-proxy' } });
    expect((await aiAdapter.generate('p')).text).toBe('via-proxy');
  });
});
