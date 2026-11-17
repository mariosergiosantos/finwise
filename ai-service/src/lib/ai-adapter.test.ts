const geminiGenerate = jest.fn();
const geminiChat = jest.fn();
jest.mock('./gemini', () => ({
  geminiModel: { generateContent: (...a: unknown[]) => geminiGenerate(...a) },
  geminiChatClient: { chat: (...a: unknown[]) => geminiChat(...a) },
}));

const lmstudioGenerate = jest.fn();
const lmstudioChat = jest.fn();
jest.mock('./lmstudio', () => ({
  lmstudioClient: { generate: (...a: unknown[]) => lmstudioGenerate(...a), chat: (...a: unknown[]) => lmstudioChat(...a) },
  LMSTUDIO_MODEL: 'qwen/qwen3.5-9b',
}));

const openrouterGenerate = jest.fn();
const openrouterChat = jest.fn();
jest.mock('./openrouter', () => ({
  openrouterClient: { generate: (...a: unknown[]) => openrouterGenerate(...a), chat: (...a: unknown[]) => openrouterChat(...a) },
}));

const anthropicGenerate = jest.fn();
const anthropicChat = jest.fn();
jest.mock('./anthropic', () => ({
  anthropicClient: { generate: (...a: unknown[]) => anthropicGenerate(...a), chat: (...a: unknown[]) => anthropicChat(...a) },
}));

import { env } from '../config/env';
import { AIAdapter, getAIAdapter, aiAdapter, NoChatProviderError } from './ai-adapter';

beforeEach(() => {
  jest.clearAllMocks();
  process.env.AI_PROVIDERS = 'gemini,lmstudio';
});

describe('AIAdapter.generate', () => {
  it('retorna conteúdo do gemini em caso de sucesso', async () => {
    geminiGenerate.mockResolvedValue({ response: { text: () => 'ok gemini' } });
    const result = await new AIAdapter().generate('p');
    expect(result).toMatchObject({ text: 'ok gemini', provider: 'gemini' });
    expect(lmstudioGenerate).not.toHaveBeenCalled();
  });

  it('faz fallback para lmstudio quando gemini falha', async () => {
    geminiGenerate.mockRejectedValue(new Error('gemini down'));
    lmstudioGenerate.mockResolvedValue('ok lmstudio');
    const result = await new AIAdapter().generate('p', { format: 'json' });
    expect(result).toMatchObject({ text: 'ok lmstudio', provider: 'lmstudio' });
    expect(lmstudioGenerate).toHaveBeenCalledWith('p', { format: 'json' });
  });

  it('lança erro quando todos os providers falham', async () => {
    geminiGenerate.mockRejectedValue(new Error('g'));
    lmstudioGenerate.mockRejectedValue(new Error('o'));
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
    process.env.AI_PROVIDERS = 'anthropic,openrouter,gemini,lmstudio';
    anthropicGenerate.mockResolvedValue('ok claude');
    const result = await new AIAdapter().generate('p', { format: 'json' });
    expect(result).toMatchObject({ text: 'ok claude', provider: 'anthropic' });
    expect(anthropicGenerate).toHaveBeenCalledWith('p', { format: 'json' });
    expect(openrouterGenerate).not.toHaveBeenCalled();
  });

  it('cai em cascata até o lmstudio', async () => {
    process.env.AI_PROVIDERS = 'anthropic,openrouter,gemini,lmstudio';
    anthropicGenerate.mockRejectedValue(new Error('a'));
    openrouterGenerate.mockRejectedValue(new Error('r'));
    geminiGenerate.mockRejectedValue(new Error('g'));
    lmstudioGenerate.mockResolvedValue('ok lmstudio');
    const result = await new AIAdapter().generate('p');
    expect(result).toMatchObject({ text: 'ok lmstudio', provider: 'lmstudio' });
  });

  it('usa openrouter quando é o primeiro da lista', async () => {
    process.env.AI_PROVIDERS = 'openrouter,lmstudio';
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
    lmstudioGenerate.mockResolvedValue('ok lmstudio');

    const adapter = new AIAdapter(1000);
    const promise = adapter.generate('p');

    await jest.advanceTimersByTimeAsync(1000);
    const result = await promise;

    expect(result).toMatchObject({ text: 'ok lmstudio', provider: 'lmstudio' });
  });

  it('rejeita com a mensagem de timeout quando os dois provedores travam', async () => {
    geminiGenerate.mockImplementation(() => new Promise(() => {}));
    lmstudioGenerate.mockImplementation(() => new Promise(() => {}));

    const adapter = new AIAdapter(1000);
    const promise = adapter.generate('p');
    promise.catch(() => {});

    await jest.advanceTimersByTimeAsync(1000);
    await jest.advanceTimersByTimeAsync(1000);

    await expect(promise).rejects.toThrow(
      'All AI providers failed. Last error: AI provider lmstudio timed out after 1000ms',
    );
  });

  it('não deixa timer pendente quando o provedor responde antes do timeout', async () => {
    geminiGenerate.mockResolvedValue({ response: { text: () => 'ok gemini' } });

    const adapter = new AIAdapter(1000);
    await adapter.generate('p');

    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('AIAdapter.chat', () => {
  const request = { system: 's', messages: [{ role: 'user' as const, content: 'oi' }], tools: [], maxOutputTokens: 100 };
  const finalTurn = { kind: 'final' as const, text: 'ok' };
  let mutableEnv: { LMSTUDIO_TOOL_MODE: string };

  beforeEach(() => {
    mutableEnv = env as unknown as { LMSTUDIO_TOOL_MODE: string };
    mutableEnv.LMSTUDIO_TOOL_MODE = 'prompted';
    jest.spyOn(console, 'info').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'debug').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('usa o primeiro provedor com timeout limitado pelo prazo', async () => {
    geminiChat.mockResolvedValue(finalTurn);
    const result = await new AIAdapter(25000).chat(request, { deadlineAt: Date.now() + 5000 });
    expect(result).toMatchObject({ turn: finalTurn, provider: 'gemini' });
    expect(geminiChat.mock.calls[0][0].timeoutMs).toBeLessThanOrEqual(5000);
    expect(geminiChat.mock.calls[0][0].timeoutMs).toBeGreaterThan(4000);
  });

  it('faz failover para o lmstudio (prompted) quando o gemini falha', async () => {
    geminiChat.mockRejectedValue(new Error('gemini down'));
    lmstudioGenerate.mockResolvedValue('{"action":"final","answer":"local"}');
    const result = await new AIAdapter().chat(request);
    expect(result).toMatchObject({ turn: { kind: 'final', text: 'local' }, provider: 'lmstudio' });
  });

  it('modo native do lmstudio chama o cliente de chat', async () => {
    mutableEnv.LMSTUDIO_TOOL_MODE = 'native';
    process.env.AI_PROVIDERS = 'lmstudio';
    lmstudioChat.mockResolvedValue(finalTurn);
    await expect(new AIAdapter().chat(request)).resolves.toMatchObject({ provider: 'lmstudio' });
    expect(lmstudioChat).toHaveBeenCalled();
  });

  it('com provedor preferido nao faz failover para outro', async () => {
    geminiChat.mockRejectedValue(new Error('gemini down'));
    await expect(new AIAdapter().chat(request, { preferredProvider: 'gemini' })).rejects.toThrow(
      'All AI chat providers failed. Last error: gemini down',
    );
    expect(lmstudioGenerate).not.toHaveBeenCalled();
  });

  it('lanca NoChatProviderError quando so ha lmstudio em modo off', async () => {
    mutableEnv.LMSTUDIO_TOOL_MODE = 'off';
    process.env.AI_PROVIDERS = 'lmstudio';
    const adapter = new AIAdapter();
    expect(adapter.chatProviderNames()).toEqual([]);
    await expect(adapter.chat(request)).rejects.toBeInstanceOf(NoChatProviderError);
  });

  it('falha quando o prazo ja estourou, sem chamar o provedor', async () => {
    await expect(new AIAdapter().chat(request, { deadlineAt: Date.now() - 1 })).rejects.toThrow('chat deadline exceeded');
    expect(geminiChat).not.toHaveBeenCalled();
  });

  it('suporta anthropic/openrouter e expoe a fachada aiAdapter', async () => {
    process.env.AI_PROVIDERS = 'anthropic,openrouter';
    anthropicChat.mockRejectedValue(new Error('a'));
    openrouterChat.mockResolvedValue(finalTurn);
    const adapter = new AIAdapter();
    expect(adapter.chatProviderNames()).toEqual(['anthropic', 'openrouter']);
    await expect(adapter.chat(request)).resolves.toMatchObject({ provider: 'openrouter' });

    process.env.AI_PROVIDERS = 'gemini,lmstudio';
    // a fachada usa o singleton criado no primeiro uso
    expect(aiAdapter.chatProviderNames()).toEqual(expect.any(Array));
    geminiChat.mockResolvedValue(finalTurn);
    await expect(aiAdapter.chat(request)).resolves.toMatchObject({ turn: finalTurn });
  });
});
