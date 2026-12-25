import type { Prisma } from '@prisma/client';
import { env } from '../../config/env';
import { aiAdapter, NoChatProviderError, type AIAdapter, type AIProvider } from '../../lib/ai-adapter';
import type { ChatMessage, ChatUsage } from '../../lib/ai-chat/types';
import { createServiceLogger } from '../../lib/logger-instance';
import { financeToolsClient, ToolHttpError } from '../../lib/tools-http.client';
import {
  ChatError,
  ChatScopeForbiddenError,
  ChatTimeoutError,
  ChatUnavailableError,
  ConversationNotFoundError,
  markAiConsumed,
} from './chat.errors';
import { buildPreinjectedPrompt, buildSystemPrompt, pickKeywordTools } from './chat.prompts';
import { chatRepository, type ChatRepository } from './chat.repository';
import { buildToolsFor, toToolDefinition } from './tools/tool-catalog';
import { ToolExecutor, type ToolExecutorContext } from './tools/tool-executor';

const logger = createServiceLogger('ChatService');

const MAX_CALLS_PER_STEP = 4;
const MAX_CALLS_PER_TURN = 10;
/** Tempo reservado no fim do prazo para a resposta final (sem ferramentas). */
const FINAL_RESERVE_MS = 15_000;
/** Saida e resposta comportam a listagem de 100 transações, uma por linha. */
const MAX_OUTPUT_TOKENS = 8192;
const TEMPERATURE = 0.2;
/** Modelo local pequeno: menos passos e saida deterministica. */
const WEAK_MODEL_MAX_STEPS = 3;
const MAX_REPLY_CHARS = 16_000;
const MAX_HISTORY_MESSAGE_CHARS = 2000;
const MAX_TITLE_CHARS = 60;
const FALLBACK_REPLY = 'Não consegui montar uma resposta com os dados disponíveis. Tente reformular a pergunta ou delimitar o período.';

export interface ChatConfig {
  maxSteps: number;
  deadlineMs: number;
  historyMessages: number;
  maxResultBytes: number;
}

export interface ChatServiceDeps {
  ai: Pick<AIAdapter, 'chat' | 'generate'>;
  repo: ChatRepository;
  clients: ToolExecutorContext['clients'];
  config: ChatConfig;
  now: () => Date;
}

export interface ChatTurnInput {
  userId: string;
  conversationId?: string;
  content: string;
  /** self | family | uuid de membro. */
  scope: string;
  /** Features do plano do usuario (ja verificadas pelo controller). */
  features: ReadonlySet<string>;
}

export interface ChatTurnResult {
  conversationId: string;
  message: { id: string; role: 'assistant'; content: string; createdAt: Date };
  meta: { steps: number; toolsUsed: string[]; provider: string; degraded: boolean; partial: boolean };
}

interface Reply {
  text: string;
  partial: boolean;
  provider: string;
  steps: number;
  usage: ChatUsage;
  degraded: boolean;
}

interface TurnContext {
  userId: string;
  system: string;
  messages: ChatMessage[];
  executor: ToolExecutor;
  toolDefinitions: ReturnType<typeof toToolDefinition>[];
  deadlineAt: number;
  /** `consumed` vira true quando a IA responde (mesmo que o turno falhe depois): o custo foi gasto. */
  tracker: { aiConsumed: boolean };
}

const scopeModeOf = (scope: string): 'self' | 'family' | 'member' => (scope === 'self' ? 'self' : scope === 'family' ? 'family' : 'member');

/** Junta mensagens consecutivas do mesmo papel e garante que o historico comece pelo usuario. */
function normalizeHistory(rows: Array<{ role: string; content: string }>): ChatMessage[] {
  const result: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  for (const row of rows) {
    if (row.role !== 'user' && row.role !== 'assistant') continue;
    const content = row.content.slice(0, MAX_HISTORY_MESSAGE_CHARS);
    const last = result[result.length - 1];

    if (last && last.role === row.role) last.content += `\n${content}`;
    else result.push({ role: row.role, content });
  }

  while (result.length > 0 && result[0].role !== 'user') result.shift();
  return result;
}

const mergeUsage = (total: ChatUsage, usage?: ChatUsage): ChatUsage => ({
  promptTokens: (total.promptTokens ?? 0) + (usage?.promptTokens ?? 0),
  completionTokens: (total.completionTokens ?? 0) + (usage?.completionTokens ?? 0),
});

/**
 * Orquestra uma pergunta do chat: monta as ferramentas permitidas ao usuario, roda o loop
 * (IA -> ferramenta -> IA ...) com limite de passos, de chamadas e de tempo, e so grava a
 * conversa quando ha resposta (uma falha nao deixa pergunta sem resposta no historico).
 */
export class ChatService {
  private readonly deps: ChatServiceDeps;

  constructor(deps?: Partial<ChatServiceDeps>) {
    this.deps = {
      ai: deps?.ai ?? aiAdapter,
      repo: deps?.repo ?? chatRepository,
      clients: deps?.clients ?? { finance: financeToolsClient },
      config: deps?.config ?? {
        maxSteps: env.AI_CHAT_MAX_STEPS,
        deadlineMs: env.AI_CHAT_DEADLINE_MS,
        historyMessages: env.AI_CHAT_HISTORY_MESSAGES,
        maxResultBytes: env.AI_CHAT_MAX_TOOL_RESULT_BYTES,
      },
      now: deps?.now ?? (() => new Date()),
    };
  }

  async runTurn(input: ChatTurnInput): Promise<ChatTurnResult> {
    const tracker = { aiConsumed: false };

    try {
      return await this.runTurnInternal(input, tracker);
    } catch (error) {
      // O controller so devolve a cota diaria quando a IA nao foi usada (ver chat.controller.ts).
      if (tracker.aiConsumed) markAiConsumed(error);
      throw error;
    }
  }

  /** Valida a visao pedida (membro do grupo familiar) ANTES de qualquer chamada de IA. */
  private async validateScope(userId: string, scope: string): Promise<void> {
    if (scope === 'self' || scope === userId) return;

    try {
      await this.deps.clients.finance.post('/internal/ai-tools/scope', { userId, scope });
    } catch (error) {
      if (error instanceof ToolHttpError && error.status === 403) throw new ChatScopeForbiddenError(error.message);
      if (error instanceof ToolHttpError && error.status === 404) {
        // Core ainda na versao antiga, sem a rota /scope (ordem de subida do deploy). O escopo
        // continua validado por ferramenta (`resolveDataScope` em cada /internal/ai-tools/*).
        logger.warn({}, 'Chat: rota /internal/ai-tools/scope inexistente no core (versao antiga); seguindo sem a pre-validacao');
        return;
      }
      logger.error({ error: error instanceof Error ? error.message : String(error) }, 'Chat scope validation failed');
      throw new ChatUnavailableError();
    }
  }

  private async runTurnInternal(input: ChatTurnInput, tracker: TurnContext['tracker']): Promise<ChatTurnResult> {
    const { repo, config } = this.deps;
    const { userId, content, scope } = input;
    const startedAt = this.deps.now();

    if (input.conversationId && !(await repo.findConversation(userId, input.conversationId))) {
      throw new ConversationNotFoundError();
    }

    await this.validateScope(userId, scope);

    const previous = input.conversationId ? await repo.recentMessages(userId, input.conversationId, config.historyMessages) : [];
    // Normaliza JA com a pergunta nova: se a ultima mensagem do historico for do usuario (a resposta
    // anterior foi parcial e fica de fora), as duas se juntam em vez de virarem dois turnos `user`.
    const messages = normalizeHistory([...previous, { role: 'user', content }]);

    const tools = buildToolsFor({ features: input.features });
    const executor = new ToolExecutor({
      userId,
      scope,
      tools,
      clients: this.deps.clients,
      maxResultBytes: config.maxResultBytes,
    });

    const reply = await this.generateReply({
      userId,
      system: buildSystemPrompt({ now: startedAt, scopeMode: scopeModeOf(scope) }),
      messages,
      executor,
      toolDefinitions: tools.map(toToolDefinition),
      deadlineAt: startedAt.getTime() + config.deadlineMs,
      tracker,
    });

    const conversationId = input.conversationId ?? (await this.createConversation(userId, content));
    await repo.addMessage({ conversationId, userId, role: 'user', content, scope, createdAt: startedAt });
    const saved = await repo.addMessage({
      conversationId,
      userId,
      role: 'assistant',
      content: reply.text,
      scope,
      status: reply.partial ? 'partial' : 'ok',
      provider: reply.provider,
      steps: reply.steps,
      promptTokens: reply.usage.promptTokens,
      completionTokens: reply.usage.completionTokens,
      toolTrace: executor.trace as unknown as Prisma.InputJsonValue,
    });
    await repo.touchConversation(conversationId);

    const toolsUsed = [...new Set(executor.trace.filter((entry) => entry.ok).map((entry) => entry.tool))];
    logger.info(
      { userId, conversationId, provider: reply.provider, steps: reply.steps, toolsUsed, degraded: reply.degraded, durationMs: this.deps.now().getTime() - startedAt.getTime() },
      'Chat turn answered',
    );

    return {
      conversationId,
      message: { id: saved.id, role: 'assistant', content: saved.content, createdAt: saved.createdAt },
      meta: { steps: reply.steps, toolsUsed, provider: reply.provider, degraded: reply.degraded, partial: reply.partial },
    };
  }

  private async createConversation(userId: string, firstQuestion: string): Promise<string> {
    const title = firstQuestion.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_CHARS) || null;
    return (await this.deps.repo.createConversation(userId, title)).id;
  }

  private async generateReply(context: TurnContext): Promise<Reply> {
    try {
      return await this.runWithRestart(context);
    } catch (error) {
      if (error instanceof NoChatProviderError) {
        // Nenhum provedor com tool calling (ex.: so LM Studio com LMSTUDIO_TOOL_MODE=off).
        return this.runPreinjected(context);
      }
      throw error;
    }
  }

  /** Se o provedor cair no meio do loop (o failover so vale no 1o passo), recomeca o turno uma vez. */
  private async runWithRestart(context: TurnContext): Promise<Reply> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.runLoop(context);
      } catch (error) {
        if (error instanceof ChatError || error instanceof NoChatProviderError) throw error;

        const remaining = context.deadlineAt - this.deps.now().getTime();
        if (remaining <= 0) throw new ChatTimeoutError();
        if (attempt >= 1 || remaining < FINAL_RESERVE_MS) throw this.unavailable(error);

        logger.warn({ userId: context.userId, error: error instanceof Error ? error.message : String(error) }, 'Chat provider failed mid-turn; restarting once');
      }
    }
  }

  private unavailable(error: unknown): ChatError {
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ error: message }, 'Chat turn failed');
    return /deadline exceeded/i.test(message) ? new ChatTimeoutError() : new ChatUnavailableError();
  }

  private async runLoop(context: TurnContext): Promise<Reply> {
    const { ai, config } = this.deps;
    const conversation: ChatMessage[] = [...context.messages];
    let provider: AIProvider['name'] | undefined;
    let steps = 0;
    let totalCalls = 0;
    let usage: ChatUsage = {};

    for (;;) {
      const weak = provider === 'lmstudio';
      const maxSteps = weak ? Math.min(config.maxSteps, WEAK_MODEL_MAX_STEPS) : config.maxSteps;
      const toolsAllowed =
        context.toolDefinitions.length > 0 &&
        steps < maxSteps &&
        totalCalls < MAX_CALLS_PER_TURN &&
        this.deps.now().getTime() < context.deadlineAt - FINAL_RESERVE_MS;

      const result = await ai.chat(
        {
          system: context.system,
          messages: conversation,
          tools: toolsAllowed ? context.toolDefinitions : [],
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          temperature: weak ? 0 : TEMPERATURE,
        },
        { preferredProvider: provider, deadlineAt: context.deadlineAt },
      );

      context.tracker.aiConsumed = true;
      provider = result.provider;
      usage = mergeUsage(usage, result.turn.usage);
      const turn = result.turn;

      if (turn.kind === 'final') {
        return this.reply(turn.text, false, result.provider, steps, usage);
      }

      // O modelo pediu ferramenta quando nao havia mais orcamento: usa o texto que veio, se houver.
      if (!toolsAllowed) {
        return this.reply(turn.text ?? '', true, result.provider, steps, usage);
      }

      steps++;
      conversation.push({ role: 'assistant', content: turn.text ?? '', toolCalls: turn.calls, providerRaw: turn.providerRaw });

      let executed = 0;
      for (const call of turn.calls) {
        // Toda chamada precisa de uma resposta (os provedores exigem); as que passam do limite recebem erro.
        if (executed >= MAX_CALLS_PER_STEP || totalCalls >= MAX_CALLS_PER_TURN) {
          conversation.push({ role: 'tool', toolCallId: call.id, name: call.name, content: JSON.stringify({ error: 'Limite de consultas por pergunta atingido.' }), isError: true });
          continue;
        }

        const output = await context.executor.execute(call);
        executed++;
        totalCalls++;
        conversation.push({ role: 'tool', toolCallId: call.id, name: call.name, content: output.content, isError: output.isError });
      }
    }
  }

  /** Modo sem tool calling: consulta os dados no codigo e pede so a redacao a IA. */
  private async runPreinjected(context: TurnContext): Promise<Reply> {
    const question = [...context.messages].reverse().find((message) => message.role === 'user')?.content ?? '';
    const planned = [{ tool: 'get_financial_overview', args: {} as Record<string, unknown> }, ...pickKeywordTools(question)].filter((item) =>
      context.executor.has(item.tool),
    );

    const data: Array<{ tool: string; result: string }> = [];
    for (const [index, item] of planned.entries()) {
      const output = await context.executor.execute({ id: `pre_${index}`, name: item.tool, args: item.args });
      if (!output.isError) data.push({ tool: item.tool, result: output.content });
    }

    if (data.length === 0) {
      throw new ChatUnavailableError('Não consegui consultar seus dados agora. Tente novamente em instantes.');
    }

    try {
      const response = await this.deps.ai.generate(buildPreinjectedPrompt(context.system, context.messages, data));
      context.tracker.aiConsumed = true;
      return this.reply(response.text, false, response.provider, 0, {}, true);
    } catch (error) {
      throw this.unavailable(error);
    }
  }

  private reply(text: string, partial: boolean, provider: string, steps: number, usage: ChatUsage, degraded = false): Reply {
    const clean = text.trim().slice(0, MAX_REPLY_CHARS);
    return { text: clean || FALLBACK_REPLY, partial: partial || clean.length === 0, provider, steps, usage, degraded };
  }
}

export const chatService = new ChatService();
