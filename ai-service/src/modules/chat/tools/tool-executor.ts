import type { ToolCall } from '../../../lib/ai-chat/types';
import { ToolHttpError, type ToolsHttpClient } from '../../../lib/tools-http.client';
import { ChatScopeForbiddenError } from '../chat.errors';
import { limitToolResult } from './limit-result';
import type { ToolSpec } from './tool-catalog';

export interface ToolTraceEntry {
  tool: string;
  args: unknown;
  ms: number;
  ok: boolean;
  bytes: number;
  cached?: boolean;
}

export interface ToolExecution {
  /** Conteudo (JSON) devolvido a IA como resultado da ferramenta. */
  content: string;
  isError: boolean;
}

export interface ToolExecutorContext {
  /** Do JWT do usuario: nunca vem do modelo. */
  userId: string;
  /** Visao pedida pelo front (self, family ou uuid de membro); validada pelo servico de dados. */
  scope: string;
  /** Ferramentas permitidas NESTA requisicao (plano + ambiente). */
  tools: ToolSpec[];
  clients: { finance: ToolsHttpClient; wealth: ToolsHttpClient | null };
  maxResultBytes: number;
}

const errorResult = (message: string): ToolExecution => ({ content: JSON.stringify({ error: message }), isError: true });

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Executa as chamadas de ferramenta pedidas pela IA. A IA so escolhe a ferramenta e os
 * argumentos; aqui eles sao validados (allowlist + Zod estrito) e o `userId`/`scope` reais
 * sao injetados. Nada que o modelo diga muda de quem sao os dados consultados.
 */
export class ToolExecutor {
  readonly trace: ToolTraceEntry[] = [];
  private readonly byName: Map<string, ToolSpec>;
  private readonly cache = new Map<string, ToolExecution>();

  constructor(private readonly context: ToolExecutorContext) {
    this.byName = new Map(context.tools.map((tool) => [tool.name, tool]));
  }

  has(name: string): boolean {
    return this.byName.has(name);
  }

  async execute(call: ToolCall): Promise<ToolExecution> {
    const started = performance.now();
    const spec = this.byName.get(call.name);

    if (!spec) {
      this.record(call, started, errorResult(''), false);
      return errorResult(`Ferramenta "${String(call.name).slice(0, 40)}" não disponível. Use apenas: ${[...this.byName.keys()].join(', ')}.`);
    }

    const parsed = spec.schema.safeParse(call.args ?? {});
    if (!parsed.success) {
      const detail = parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join('.') || 'argumentos'}: ${issue.message}`)
        .join('; ');
      const result = errorResult(`Argumentos inválidos para ${spec.name}: ${detail}`);
      this.record(call, started, result, false);
      return result;
    }

    // Mesma chamada repetida no turno: devolve o resultado anterior sem custo.
    const key = `${spec.name}:${stableStringify(parsed.data)}`;
    const cached = this.cache.get(key);
    if (cached) {
      this.record(call, started, cached, true, true);
      return cached;
    }

    const client = spec.target === 'wealth' ? this.context.clients.wealth : this.context.clients.finance;
    if (!client) {
      const result = errorResult(`${spec.name} não está disponível neste ambiente.`);
      this.record(call, started, result, false);
      return result;
    }

    let result: ToolExecution;
    try {
      const raw = await client.post(spec.path, { ...parsed.data, userId: this.context.userId, scope: this.context.scope });
      const limited = limitToolResult(raw, this.context.maxResultBytes);
      result = { content: limited.json, isError: false };
    } catch (error) {
      if (error instanceof ToolHttpError && error.status === 403) {
        // Escopo recusado (membro fora do grupo familiar): nao e problema da ferramenta, aborta o turno.
        throw new ChatScopeForbiddenError(error.message);
      }

      result =
        error instanceof ToolHttpError && error.status === 400
          ? errorResult(error.message)
          : errorResult('Não foi possível consultar os dados agora.');
    }

    if (!result.isError) this.cache.set(key, result);
    this.record(call, started, result, !result.isError);
    return result;
  }

  private record(call: ToolCall, started: number, result: ToolExecution, ok: boolean, cached = false): void {
    this.trace.push({
      tool: String(call.name).slice(0, 60),
      args: call.args ?? {},
      ms: Math.round(performance.now() - started),
      ok,
      bytes: Buffer.byteLength(result.content, 'utf8'),
      ...(cached ? { cached: true } : {}),
    });
  }
}
