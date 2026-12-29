jest.mock('../../lib/prisma', () => ({ prisma: {} }));
jest.mock('../../lib/internal-jwt', () => ({ signInternalToken: jest.fn(() => 'token') }));

import { NoChatProviderError } from '../../lib/ai-adapter';
import { ToolHttpError, type ToolsHttpClient } from '../../lib/tools-http.client';
import {
  ChatScopeForbiddenError,
  ChatTimeoutError,
  ChatUnavailableError,
  ConversationNotFoundError,
  wasAiConsumed,
} from './chat.errors';
import { ChatService, chatService, type ChatTurnInput } from './chat.service';

const START = new Date('2026-11-15T12:00:00Z').getTime();
let clock = START;

const ai = { chat: jest.fn(), generate: jest.fn() };
const repo = {
  findConversation: jest.fn(),
  recentMessages: jest.fn(),
  createConversation: jest.fn(),
  addMessage: jest.fn(),
  touchConversation: jest.fn(),
};
const finance = { post: jest.fn() };

const make = (over: { maxSteps?: number; historyMessages?: number } = {}) =>
  new ChatService({
    ai: ai as never,
    repo: repo as never,
    clients: { finance: finance as unknown as ToolsHttpClient },
    config: { maxSteps: over.maxSteps ?? 5, deadlineMs: 80_000, historyMessages: over.historyMessages ?? 10, maxResultBytes: 6000 },
    now: () => new Date(clock),
  });

const input = (over: Partial<ChatTurnInput> = {}): ChatTurnInput => ({
  userId: 'u1',
  content: 'quanto gastei com mercado?',
  scope: 'self',
  features: new Set(['ai_chat', 'wealth_management']),
  ...over,
});

const usage = { promptTokens: 10, completionTokens: 5 };
const final = (text: string, provider = 'gemini') => ({ turn: { kind: 'final', text, usage }, provider, durationMs: 1 });
const callsTurn = (calls: Array<{ id: string; name: string; args?: unknown }>, provider = 'gemini', extra: Record<string, unknown> = {}) => ({
  turn: { kind: 'tool_calls', calls: calls.map((call) => ({ args: {}, ...call })), usage, ...extra },
  provider,
  durationMs: 1,
});

interface Seen {
  messages: Array<Record<string, any>>;
  toolNames: string[];
  temperature?: number;
  system: string;
  options: Record<string, any>;
}

/** Roteiro de respostas da IA; guarda um retrato de cada chamada (o array de mensagens e mutado no loop). */
function script(...steps: unknown[]): Seen[] {
  const seen: Seen[] = [];
  let index = 0;

  ai.chat.mockImplementation(async (request: any, options: any) => {
    seen.push({
      messages: JSON.parse(JSON.stringify(request.messages)),
      toolNames: request.tools.map((tool: { name: string }) => tool.name),
      temperature: request.temperature,
      system: request.system,
      options,
    });
    const step = steps[Math.min(index++, steps.length - 1)];
    if (step instanceof Error) throw step;
    if (typeof step === 'function') return (step as () => unknown)();
    return step;
  });

  return seen;
}

beforeEach(() => {
  jest.resetAllMocks();
  clock = START;
  jest.spyOn(console, 'info').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  repo.findConversation.mockResolvedValue({ id: 'conv-1' });
  repo.recentMessages.mockResolvedValue([]);
  repo.createConversation.mockResolvedValue({ id: 'conv-new' });
  repo.addMessage.mockImplementation(async (message: { content: string }) => ({ id: 'msg-id', content: message.content, createdAt: new Date(clock) }));
  repo.touchConversation.mockResolvedValue({});
  finance.post.mockResolvedValue({ totals: { expenses: 350 } });
});

describe('resposta direta', () => {
  it('responde sem ferramentas, cria a conversa e grava pergunta e resposta', async () => {
    const seen = script(final('Você gastou R$ 350,00.'));

    const result = await make().runTurn(input({ content: '  quanto gastei com mercado?  ' }));

    expect(result).toEqual({
      conversationId: 'conv-new',
      message: { id: 'msg-id', role: 'assistant', content: 'Você gastou R$ 350,00.', createdAt: new Date(START) },
      meta: { steps: 0, toolsUsed: [], provider: 'gemini', degraded: false, partial: false },
    });
    expect(repo.findConversation).not.toHaveBeenCalled();
    expect(repo.createConversation).toHaveBeenCalledWith('u1', 'quanto gastei com mercado?');

    const [userMessage, assistantMessage] = repo.addMessage.mock.calls.map((call) => call[0]);
    expect(userMessage).toMatchObject({ conversationId: 'conv-new', userId: 'u1', role: 'user', scope: 'self', createdAt: new Date(START) });
    expect(assistantMessage).toMatchObject({ role: 'assistant', status: 'ok', provider: 'gemini', steps: 0, promptTokens: 10, completionTokens: 5, toolTrace: [] });
    expect(repo.touchConversation).toHaveBeenCalledWith('conv-new');

    expect(seen).toHaveLength(1);
    expect(seen[0].options).toEqual({ preferredProvider: undefined, deadlineAt: START + 80_000 });
    expect(seen[0].temperature).toBe(0.2);
    expect(seen[0].system).toContain('Data de hoje: 2026-11-15');
    expect(seen[0].toolNames).toEqual(expect.arrayContaining(['aggregate_transactions', 'get_investments']));
    expect(seen[0].messages).toEqual([{ role: 'user', content: 'quanto gastei com mercado?  ' }].map((m) => ({ ...m, content: '  quanto gastei com mercado?  ' })));
  });

  it('título da conversa: primeiras palavras, e nulo quando só há espaços', async () => {
    script(final('ok'));
    await make().runTurn(input({ content: `${'palavra '.repeat(20)}fim` }));
    expect(repo.createConversation.mock.calls[0][1]).toHaveLength(60);

    await make().runTurn(input({ content: '   ' }));
    expect(repo.createConversation.mock.calls[1][1]).toBeNull();
  });

  it('resposta vazia vira texto padrão marcado como parcial; respostas enormes são cortadas', async () => {
    script(final('   '));
    const empty = await make().runTurn(input());
    expect(empty.message.content).toContain('Não consegui montar uma resposta');
    expect(empty.meta.partial).toBe(true);
    expect(repo.addMessage.mock.calls[1][0].status).toBe('partial');

    script(final('x'.repeat(30_000)));
    expect((await make().runTurn(input())).message.content).toHaveLength(16_000);
  });

  it('dá espaço de saída para listar até 100 transações', async () => {
    script(final('ok'));
    await make().runTurn(input());
    expect(ai.chat.mock.calls[0][0].maxOutputTokens).toBe(8192);
  });

  it('o escopo escolhido vai para o prompt e para a mensagem gravada', async () => {
    const seen = script(final('ok'));

    await make().runTurn(input({ scope: 'family' }));
    expect(seen[0].system).toContain('FAMÍLIA');
    expect(repo.addMessage.mock.calls[0][0].scope).toBe('family');

    await make().runTurn(input({ scope: '11111111-1111-4111-8111-111111111111' }));
    expect(seen[1].system).toContain('UM membro');
  });
});

describe('ferramentas oferecidas', () => {
  it('sem wealth_management no plano não oferece investimentos nem financiamentos', async () => {
    const seen = script(final('ok'));

    await make().runTurn(input({ features: new Set(['ai_chat']) }));

    for (const call of seen) expect(call.toolNames).not.toEqual(expect.arrayContaining(['get_investments']));
    expect(seen[0].toolNames).toContain('get_goals');
  });
});

describe('loop de ferramentas', () => {
  it('chama a ferramenta com o usuário e o escopo reais e devolve o resultado à IA, no mesmo provedor', async () => {
    const raw = [{ functionCall: { name: 'aggregate_transactions' }, thoughtSignature: 'sig' }];
    const seen = script(
      callsTurn([{ id: 'c1', name: 'aggregate_transactions', args: { groupBy: 'category', category: 'Mercado' } }], 'gemini', { text: 'vou consultar', providerRaw: raw }),
      final('Mercado: R$ 350,00'),
    );

    const result = await make().runTurn(input({ scope: 'family' }));

    expect(finance.post).toHaveBeenCalledWith('/internal/ai-tools/transactions/aggregate', expect.objectContaining({ userId: 'u1', scope: 'family', groupBy: 'category', category: 'Mercado' }));
    expect(seen[1].options.preferredProvider).toBe('gemini');
    expect(seen[1].messages).toEqual([
      { role: 'user', content: 'quanto gastei com mercado?' },
      { role: 'assistant', content: 'vou consultar', toolCalls: [{ id: 'c1', name: 'aggregate_transactions', args: { groupBy: 'category', category: 'Mercado' } }], providerRaw: raw },
      { role: 'tool', toolCallId: 'c1', name: 'aggregate_transactions', content: '{"totals":{"expenses":350}}', isError: false },
    ]);
    expect(result.meta).toEqual({ steps: 1, toolsUsed: ['aggregate_transactions'], provider: 'gemini', degraded: false, partial: false });
    expect(repo.addMessage.mock.calls[1][0]).toMatchObject({ steps: 1, promptTokens: 20, completionTokens: 10 });
    expect(repo.addMessage.mock.calls[1][0].toolTrace).toEqual([expect.objectContaining({ tool: 'aggregate_transactions', ok: true })]);
  });

  it('ferramenta inexistente e argumentos inválidos voltam como erro e o loop segue', async () => {
    const seen = script(
      callsTurn([
        { id: 'a', name: 'apagar_tudo', args: {} },
        { id: 'b', name: 'search_transactions', args: { userId: 'outro', limit: 999 } },
      ]),
      final('Não consegui consultar.'),
    );

    const result = await make().runTurn(input());

    const toolMessages = seen[1].messages.filter((message) => message.role === 'tool');
    expect(toolMessages).toHaveLength(2);
    expect(toolMessages.every((message) => message.isError)).toBe(true);
    expect(toolMessages[0].content).toContain('não disponível');
    expect(toolMessages[1].content).toContain('Argumentos inválidos');
    expect(finance.post).not.toHaveBeenCalled();
    expect(result.meta.toolsUsed).toEqual([]);
  });

  it('executa no máximo 4 chamadas por passo; as demais recebem um erro (todas precisam de resposta)', async () => {
    const names = ['get_accounts', 'get_goals', 'get_recurring_expenses', 'list_categories', 'get_budgets_status', 'get_financial_overview'];
    const seen = script(callsTurn(names.map((name, index) => ({ id: `c${index}`, name }))), final('ok'));

    await make().runTurn(input());

    expect(finance.post).toHaveBeenCalledTimes(4);
    const toolMessages = seen[1].messages.filter((message) => message.role === 'tool');
    expect(toolMessages).toHaveLength(6);
    expect(toolMessages.slice(4).every((message) => message.isError && message.content.includes('Limite'))).toBe(true);
  });

  it('para de oferecer ferramentas ao chegar em 10 chamadas na pergunta', async () => {
    const batch = (prefix: string) => callsTurn(['a', 'b', 'c', 'd'].map((letter) => ({ id: `${prefix}${letter}`, name: 'get_accounts' })));
    const seen = script(batch('1'), batch('2'), batch('3'), final('fim'));

    await make({ maxSteps: 8 }).runTurn(input());

    // 4 + 4 + 2 executadas = 10; o 4o pedido já vai sem ferramentas
    expect(finance.post).toHaveBeenCalledTimes(1); // mesma chamada: cache do turno
    expect(seen[3].toolNames).toEqual([]);
    expect(seen[2].toolNames.length).toBeGreaterThan(0);
  });

  it('no limite de passos faz a chamada final sem ferramentas e usa o texto, se vier', async () => {
    const step = (name: string) => callsTurn([{ id: name, name }]);

    const finalAnswer = script(step('get_accounts'), step('get_goals'), final('Resumo do que consegui'));
    const a = await make({ maxSteps: 2 }).runTurn(input());
    expect(finalAnswer[2].toolNames).toEqual([]);
    expect(a).toMatchObject({ message: { content: 'Resumo do que consegui' }, meta: { steps: 2, partial: false } });

    script(step('get_accounts'), step('get_goals'), callsTurn([{ id: 'x', name: 'get_accounts' }], 'gemini', { text: 'Resposta parcial' }));
    const b = await make({ maxSteps: 2 }).runTurn(input());
    expect(b.message.content).toBe('Resposta parcial');
    expect(b.meta.partial).toBe(true);

    script(step('get_accounts'), step('get_goals'), callsTurn([{ id: 'x', name: 'get_accounts' }]));
    const c = await make({ maxSteps: 2 }).runTurn(input());
    expect(c.message.content).toContain('Não consegui montar');
    expect(c.meta.partial).toBe(true);
  });

  it('perto do fim do prazo reserva o tempo da resposta final (sem ferramentas)', async () => {
    const seen = script(
      () => {
        clock = START + 70_000;
        return callsTurn([{ id: 'c1', name: 'get_accounts' }]);
      },
      final('resposta final'),
    );

    await make().runTurn(input());

    expect(seen[0].toolNames.length).toBeGreaterThan(0);
    expect(seen[1].toolNames).toEqual([]);
  });

  it('modelo local pequeno: temperatura 0 e no máximo 3 passos', async () => {
    const step = (name: string) => callsTurn([{ id: name, name }], 'lmstudio');
    const seen = script(step('get_accounts'), step('get_goals'), step('get_recurring_expenses'), final('ok', 'lmstudio'));

    const result = await make({ maxSteps: 5 }).runTurn(input());

    expect(seen[0].temperature).toBe(0.2);
    expect(seen[1].temperature).toBe(0);
    expect(seen[2].toolNames.length).toBeGreaterThan(0);
    expect(seen[3].toolNames).toEqual([]);
    expect(result.meta.provider).toBe('lmstudio');
  });
});

describe('conversa existente', () => {
  it('404 quando a conversa não é do usuário, sem chamar a IA', async () => {
    repo.findConversation.mockResolvedValue(null);
    script(final('x'));

    await expect(make().runTurn(input({ conversationId: 'conv-de-outro' }))).rejects.toThrow(ConversationNotFoundError);
    expect(repo.findConversation).toHaveBeenCalledWith('u1', 'conv-de-outro');
    expect(ai.chat).not.toHaveBeenCalled();
  });

  it('carrega o histórico normalizado: sem começar pela IA e juntando mensagens seguidas do mesmo papel', async () => {
    repo.recentMessages.mockResolvedValue([
      { role: 'assistant', content: 'resposta cortada' },
      { role: 'user', content: 'pergunta 1' },
      { role: 'user', content: 'pergunta 1b' },
      { role: 'assistant', content: 'resposta 1' },
      { role: 'system', content: 'ignorado' },
      { role: 'user', content: 'x'.repeat(5000) },
    ]);
    const seen = script(final('ok'));

    const result = await make({ historyMessages: 6 }).runTurn(input({ conversationId: 'conv-1', content: 'e no mês passado?' }));

    expect(repo.recentMessages).toHaveBeenCalledWith('u1', 'conv-1', 6);
    expect(seen[0].messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(seen[0].messages[0].content).toBe('pergunta 1\npergunta 1b');
    // a última pergunta do histórico (cortada em 2000) e a nova viram um único turno do usuário
    expect(seen[0].messages[2].content).toBe(`${'x'.repeat(2000)}\ne no mês passado?`);
    expect(result.conversationId).toBe('conv-1');
    expect(repo.createConversation).not.toHaveBeenCalled();
  });
});

describe('falhas', () => {
  it('provedor cai no meio do loop: recomeça o turno uma vez', async () => {
    const seen = script(callsTurn([{ id: 'c1', name: 'get_accounts' }]), new Error('gemini caiu'), final('ok pelo local', 'lmstudio'));

    const result = await make().runTurn(input());

    expect(seen).toHaveLength(3);
    expect(seen[2].options.preferredProvider).toBeUndefined();
    expect(seen[2].messages).toHaveLength(1);
    expect(result.meta.provider).toBe('lmstudio');
  });

  it('falhando de novo responde 503; estourar o prazo responde 504; nada é gravado', async () => {
    script(new Error('caiu'));
    await expect(make().runTurn(input())).rejects.toThrow(ChatUnavailableError);

    script(new Error('All AI chat providers failed. Last error: chat deadline exceeded'));
    await expect(make().runTurn(input())).rejects.toThrow(ChatTimeoutError);

    script(() => {
      clock = START + 80_001;
      throw new Error('qualquer');
    });
    await expect(make().runTurn(input())).rejects.toThrow(ChatTimeoutError);

    expect(repo.addMessage).not.toHaveBeenCalled();
    expect(repo.createConversation).not.toHaveBeenCalled();
  });

  it('com pouco tempo sobrando não tenta recomeçar', async () => {
    const seen = script(() => {
      clock = START + 70_000;
      throw new Error('caiu');
    });

    await expect(make().runTurn(input())).rejects.toThrow(ChatUnavailableError);
    expect(seen).toHaveLength(1);
  });

  it('escopo recusado no meio do turno (depois da IA) aborta a pergunta (403), sem recomeçar nem gravar, e conta como consumo de IA', async () => {
    const seen = script(callsTurn([{ id: 'c1', name: 'get_accounts' }]), final('nunca'));
    finance.post.mockImplementation(async (path: string) => {
      if (path === '/internal/ai-tools/scope') return { mode: 'member' };
      throw new ToolHttpError(403, 'Este usuário não faz parte do seu grupo familiar.');
    });

    const error = await make().runTurn(input({ scope: MEMBER })).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ChatScopeForbiddenError);
    expect(wasAiConsumed(error)).toBe(true);
    expect(seen).toHaveLength(1);
    expect(repo.addMessage).not.toHaveBeenCalled();
  });
});

const MEMBER = '11111111-1111-4111-8111-111111111111';

describe('escopo validado antes de qualquer custo de IA (IA-01)', () => {
  it('membro fora do grupo familiar: 403 sem chamar a IA e sem marcar consumo (a cota pode voltar)', async () => {
    script(final('nunca'));
    finance.post.mockRejectedValue(new ToolHttpError(403, 'Este usuário não faz parte do seu grupo familiar.'));

    const error = await make().runTurn(input({ scope: MEMBER })).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ChatScopeForbiddenError);
    expect(wasAiConsumed(error)).toBe(false);
    expect(ai.chat).not.toHaveBeenCalled();
    expect(ai.generate).not.toHaveBeenCalled();
    expect(finance.post).toHaveBeenCalledWith('/internal/ai-tools/scope', { userId: 'u1', scope: MEMBER });
  });

  it('membro do grupo: valida uma vez e segue para a IA; self não consulta o serviço de dados', async () => {
    script(final('ok'));
    finance.post.mockResolvedValue({ mode: 'member' });

    await make().runTurn(input({ scope: MEMBER }));
    expect(finance.post).toHaveBeenCalledTimes(1);

    finance.post.mockClear();
    script(final('ok'));
    await make().runTurn(input({ scope: 'self' }));
    expect(finance.post).not.toHaveBeenCalled();
  });

  it('core antigo sem a rota /scope (404): segue; a validação por ferramenta (resolveDataScope) continua valendo', async () => {
    script(final('ok'));
    finance.post.mockRejectedValue(new ToolHttpError(404, 'Not Found'));

    const result = await make().runTurn(input({ scope: MEMBER }));

    expect(result).toBeDefined();
    expect(ai.chat).toHaveBeenCalled();
  });

  it('serviço de dados fora do ar na validação: 503 sem chamar a IA', async () => {
    script(final('nunca'));
    finance.post.mockRejectedValue(new ToolHttpError(503, 'Não foi possível validar o grupo familiar.'));

    const error = await make().runTurn(input({ scope: 'family' })).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ChatUnavailableError);
    expect(wasAiConsumed(error)).toBe(false);
    expect(ai.chat).not.toHaveBeenCalled();
  });

  it('conversa inexistente e provedor caindo antes de qualquer resposta: nenhum consumo marcado', async () => {
    repo.findConversation.mockResolvedValue(null);
    const notFound = await make().runTurn(input({ conversationId: 'c' })).catch((e: unknown) => e);
    expect(wasAiConsumed(notFound)).toBe(false);

    repo.findConversation.mockResolvedValue({ id: 'conv-1' });
    script(new Error('caiu'));
    const down = await make().runTurn(input()).catch((e: unknown) => e);
    expect(down).toBeInstanceOf(ChatUnavailableError);
    expect(wasAiConsumed(down)).toBe(false);
  });

  it('falha depois de a IA responder (provedor cai no 2º passo, banco ao gravar) marca consumo', async () => {
    script(callsTurn([{ id: 'c1', name: 'get_accounts' }]), new Error('caiu'), new Error('caiu de novo'));
    const unavailable = await make().runTurn(input()).catch((e: unknown) => e);
    expect(unavailable).toBeInstanceOf(ChatUnavailableError);
    expect(wasAiConsumed(unavailable)).toBe(true);

    script(final('resposta'));
    repo.addMessage.mockRejectedValue(new Error('db caiu'));
    const dbFailure = await make().runTurn(input()).catch((e: unknown) => e);
    expect((dbFailure as Error).message).toBe('db caiu');
    expect(wasAiConsumed(dbFailure)).toBe(true);
  });

  it('modo sem tool calling: redação que falha não marca; redação que respondeu e falhou ao gravar marca', async () => {
    ai.chat.mockRejectedValue(new NoChatProviderError());
    ai.generate.mockRejectedValue(new Error('caiu'));
    const failed = await make().runTurn(input()).catch((e: unknown) => e);
    expect(wasAiConsumed(failed)).toBe(false);

    ai.generate.mockResolvedValue({ text: 'ok', provider: 'gemini' });
    repo.addMessage.mockRejectedValue(new Error('db caiu'));
    const saved = await make().runTurn(input()).catch((e: unknown) => e);
    expect(wasAiConsumed(saved)).toBe(true);
  });
});

describe('sem provedor com tool calling (LM Studio em modo off)', () => {
  beforeEach(() => ai.chat.mockRejectedValue(new NoChatProviderError()));

  it('consulta visão geral + ferramenta sugerida pela pergunta e pede só a redação', async () => {
    ai.generate.mockResolvedValue({ text: 'Sua carteira soma R$ 1.000,00.', provider: 'lmstudio', durationMs: 5 });

    const result = await make().runTurn(input({ content: 'como estão meus investimentos?' }));

    expect(finance.post).toHaveBeenCalledWith('/internal/ai-tools/overview', expect.objectContaining({ userId: 'u1', scope: 'self' }));
    expect(finance.post).toHaveBeenCalledWith('/internal/ai-tools/investments', expect.objectContaining({ userId: 'u1' }));
    const prompt = ai.generate.mock.calls[0][0] as string;
    expect(prompt).toContain('[get_financial_overview]');
    expect(prompt).toContain('[get_investments]');
    expect(prompt).toContain('Usuário: como estão meus investimentos?');
    expect(result).toMatchObject({ message: { content: 'Sua carteira soma R$ 1.000,00.' }, meta: { degraded: true, provider: 'lmstudio', steps: 0 } });
  });

  it('só consulta o que o plano permite', async () => {
    ai.generate.mockResolvedValue({ text: 'ok', provider: 'lmstudio', durationMs: 5 });

    await make().runTurn(input({ content: 'como estão meus investimentos?', features: new Set(['ai_chat']) }));

    expect(finance.post).not.toHaveBeenCalledWith('/internal/ai-tools/investments', expect.anything());
  });

  it('503 quando nenhuma consulta funciona ou quando a redação falha', async () => {
    finance.post.mockRejectedValue(new ToolHttpError(500, 'x'));
    await expect(make().runTurn(input({ content: 'investimentos' }))).rejects.toThrow(ChatUnavailableError);
    expect(ai.generate).not.toHaveBeenCalled();

    finance.post.mockResolvedValue({ ok: true });
    ai.generate.mockRejectedValue(new Error('tudo fora'));
    await expect(make().runTurn(input())).rejects.toThrow(ChatUnavailableError);
  });
});

describe('construção', () => {
  it('o singleton usa as dependências reais', () => {
    expect(chatService).toBeInstanceOf(ChatService);
    expect(new ChatService()).toBeInstanceOf(ChatService);
  });
});
