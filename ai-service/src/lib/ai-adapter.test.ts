const geminiGenerate = jest.fn();
jest.mock('./gemini', () => ({
  geminiModel: { generateContent: (...a: unknown[]) => geminiGenerate(...a) },
}));

const ollamaGenerate = jest.fn();
jest.mock('./ollama', () => ({
  ollamaClient: { generate: (...a: unknown[]) => ollamaGenerate(...a) },
  OLLAMA_MODEL: 'llama3',
}));

const openrouterGenerate = jest.fn();
jest.mock('./openrouter', () => ({
  openrouterClient: { generate: (...a: unknown[]) => openrouterGenerate(...a) },
}));

const anthropicGenerate = jest.fn();
jest.mock('./anthropic', () => ({
  anthropicClient: { generate: (...a: unknown[]) => anthropicGenerate(...a) },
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

describe('novos providers (anthropic, openrouter)', () => {
  it('respeita a ordem de AI_PROVIDERS e usa o primeiro que responde', async () => {
    process.env.AI_PROVIDERS = 'anthropic,openrouter,gemini,ollama';
    anthropicGenerate.mockResolvedValue('ok claude');
    const result = await new AIAdapter().generate('p', { format: 'json' });
    expect(result).toMatchObject({ text: 'ok claude', provider: 'anthropic' });
    expect(anthropicGenerate).toHaveBeenCalledWith('p', { format: 'json' });
    expect(openrouterGenerate).not.toHaveBeenCalled();
  });

  it('cai em cascata até o ollama', async () => {
    process.env.AI_PROVIDERS = 'anthropic,openrouter,gemini,ollama';
    anthropicGenerate.mockRejectedValue(new Error('a'));
    openrouterGenerate.mockRejectedValue(new Error('r'));
    geminiGenerate.mockRejectedValue(new Error('g'));
    ollamaGenerate.mockResolvedValue({ response: 'ok ollama' });
    const result = await new AIAdapter().generate('p');
    expect(result).toMatchObject({ text: 'ok ollama', provider: 'ollama' });
  });

  it('usa openrouter quando é o primeiro da lista', async () => {
    process.env.AI_PROVIDERS = 'openrouter,ollama';
    openrouterGenerate.mockResolvedValue('ok router');
    const result = await new AIAdapter().generate('p');
    expect(result).toMatchObject({ text: 'ok router', provider: 'openrouter' });
    expect(geminiGenerate).not.toHaveBeenCalled();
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

describe('AIAdapter.generate — timeout por provedor (bug 14)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('usa o próximo provedor quando o primeiro trava além do timeout', async () => {
    geminiGenerate.mockImplementation(() => new Promise(() => {}));
    ollamaGenerate.mockResolvedValue({ response: 'ok ollama' });

    const adapter = new AIAdapter(1000);
    const promise = adapter.generate('p');

    await jest.advanceTimersByTimeAsync(1000);
    const result = await promise;

    expect(result).toMatchObject({ text: 'ok ollama', provider: 'ollama' });
  });

  it('rejeita com a mensagem de timeout quando os dois provedores travam', async () => {
    geminiGenerate.mockImplementation(() => new Promise(() => {}));
    ollamaGenerate.mockImplementation(() => new Promise(() => {}));

    const adapter = new AIAdapter(1000);
    const promise = adapter.generate('p');
    promise.catch(() => {});

    await jest.advanceTimersByTimeAsync(1000);
    await jest.advanceTimersByTimeAsync(1000);

    await expect(promise).rejects.toThrow(
      'All AI providers failed. Last error: AI provider ollama timed out after 1000ms',
    );
  });

  it('não deixa timer pendente quando o provedor responde antes do timeout', async () => {
    geminiGenerate.mockResolvedValue({ response: { text: () => 'ok gemini' } });

    const adapter = new AIAdapter(1000);
    await adapter.generate('p');

    expect(jest.getTimerCount()).toBe(0);
  });
});
