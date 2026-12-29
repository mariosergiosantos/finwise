jest.mock('../../../lib/internal-jwt', () => ({ signInternalToken: jest.fn(() => 'token') }));

import { env } from '../../../config/env';
import { ToolHttpError, type ToolsHttpClient } from '../../../lib/tools-http.client';
import { ChatScopeForbiddenError } from '../chat.errors';
import { limitToolResult } from './limit-result';
import { TOOL_CATALOG, buildToolsFor, toToolDefinition } from './tool-catalog';
import { ToolExecutor } from './tool-executor';

describe('limitToolResult', () => {
  it('não mexe em resultados pequenos', () => {
    expect(limitToolResult({ a: [1, 2, 3] }, 1000)).toEqual({ json: '{"a":[1,2,3]}', truncated: false });
  });

  it('corta a MAIOR lista até caber e marca truncated, mantendo JSON válido', () => {
    const value = { totals: { x: 1 }, small: [1, 2], items: Array.from({ length: 200 }, (_, i) => ({ id: i, name: `item ${i}` })) };
    const { json, truncated } = limitToolResult(value, 800);

    const parsed = JSON.parse(json);
    expect(truncated).toBe(true);
    expect(Buffer.byteLength(json)).toBeLessThanOrEqual(800);
    expect(parsed.truncated).toBe(true);
    expect(parsed.note).toContain('refine');
    expect(parsed.totals).toEqual({ x: 1 });
    expect(parsed.small).toEqual([1, 2]);
    expect(parsed.items.length).toBeGreaterThanOrEqual(1);
    expect(parsed.items.length).toBeLessThan(200);
  });

  it('encontra listas aninhadas em objetos e em outras listas', () => {
    const value = { groups: [{ rows: Array.from({ length: 300 }, (_, i) => `linha ${i}`) }] };
    const { json } = limitToolResult(value, 500);
    expect(Buffer.byteLength(json)).toBeLessThanOrEqual(500);
    expect(JSON.parse(json).groups[0].rows.length).toBeLessThan(300);
  });

  it('sem lista para encurtar devolve só o aviso (nunca JSON quebrado)', () => {
    const { json, truncated } = limitToolResult({ text: 'x'.repeat(5000) }, 500);
    expect(truncated).toBe(true);
    expect(JSON.parse(json)).toEqual({ truncated: true, note: expect.stringContaining('refine') });
  });

  it('desiste e devolve o aviso quando as listas já estão no mínimo e ainda não cabe', () => {
    const { json } = limitToolResult({ items: ['x'.repeat(3000)], other: ['y'.repeat(3000)] }, 400);
    expect(JSON.parse(json)).toEqual({ truncated: true, note: expect.any(String) });
  });

  it('aceita raiz que é lista, sem anotar o objeto', () => {
    const { json, truncated } = limitToolResult(Array.from({ length: 500 }, (_, i) => `valor ${i}`), 300);
    expect(truncated).toBe(true);
    expect(Array.isArray(JSON.parse(json))).toBe(true);
    expect(Buffer.byteLength(json)).toBeLessThanOrEqual(300);
  });
});

describe('teto padrão do resultado de ferramenta', () => {
  it('comporta a listagem completa de 100 transações, sem cortar', () => {
    const transactions = Array.from({ length: 100 }, () => ({
      date: '2026-12-05',
      billingMonth: '2026-12',
      description: 'ç'.repeat(60),
      amount: 12345.67,
      type: 'expense',
      category: 'Alimentação',
      subcategory: 'Restaurantes e Lanches',
      account: 'PERSONNALITE MC BLACK',
      installment: '10/12',
      owner: 'membro 1',
    }));

    expect(limitToolResult({ totalCount: 100, transactions }, env.AI_CHAT_MAX_TOOL_RESULT_BYTES).truncated).toBe(false);
  });
});

describe('catálogo de ferramentas', () => {
  const byName = (name: string) => TOOL_CATALOG.find((tool) => tool.name === name)!;

  it('tem nomes únicos e todo endpoint é de consulta em /internal/ai-tools', () => {
    const names = TOOL_CATALOG.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
    for (const tool of TOOL_CATALOG) {
      expect(tool.path).toMatch(/^\/internal\/ai-tools\//);
      expect(tool.description.length).toBeGreaterThan(30);
    }
  });

  it('o modelo nunca consegue informar userId nem scope (schemas estritos)', () => {
    for (const tool of TOOL_CATALOG) {
      expect(Object.keys(tool.schema.shape)).not.toEqual(expect.arrayContaining(['userId']));
      expect(Object.keys(tool.schema.shape)).not.toEqual(expect.arrayContaining(['scope']));
      expect(tool.schema.safeParse({ userId: '11111111-1111-4111-8111-111111111111' }).success).toBe(false);
      expect(tool.schema.safeParse({ scope: 'family' }).success).toBe(false);
      expect(tool.schema.safeParse({ campoInventado: 1 }).success).toBe(false);
    }
  });

  it('aplica padrões e valida limites dos argumentos', () => {
    expect(byName('search_transactions').schema.parse({})).toMatchObject({ sortBy: 'date_desc', limit: 10 });
    // O período não ganha padrão aqui: from/to sem period precisa chegar ao core como intervalo exato.
    expect(byName('search_transactions').schema.parse({ from: '2026-07-01', to: '2026-10-31' })).not.toHaveProperty('period');
    expect(byName('aggregate_transactions').schema.parse({ groupBy: 'month', from: '2026-07-01', to: '2026-10-31' })).not.toHaveProperty('period');
    expect(byName('search_transactions').schema.safeParse({ limit: 100 }).success).toBe(true);
    expect(byName('search_transactions').schema.safeParse({ limit: 101 }).success).toBe(false);
    expect(byName('aggregate_transactions').schema.safeParse({}).success).toBe(false);
    expect(byName('aggregate_transactions').schema.parse({ groupBy: 'category' })).toMatchObject({ topN: 10, compareWithPreviousPeriod: false });
    expect(byName('get_financial_overview').schema.safeParse({ from: '01/02/2026' }).success).toBe(false);
    expect(byName('get_financings').schema.parse({})).toEqual({ status: 'active' });
  });

  it('gera JSON Schema sem $schema, com padrões opcionais e só o essencial obrigatório', () => {
    const definition = toToolDefinition(byName('aggregate_transactions'));

    expect(definition.name).toBe('aggregate_transactions');
    expect(definition.parameters).not.toHaveProperty('$schema');
    expect(definition.parameters).toMatchObject({ type: 'object', required: ['groupBy'], additionalProperties: false });
    expect((definition.parameters.properties as Record<string, unknown>).period).toBeDefined();
    expect(toToolDefinition(byName('get_accounts')).parameters).toMatchObject({ type: 'object' });
  });

  it('o plano e o ambiente filtram as ferramentas oferecidas', () => {
    const base = new Set(['ai_chat']);
    const names = (features: Set<string>) => buildToolsFor({ features }).map((tool) => tool.name);

    expect(names(base)).not.toContain('get_investments');
    expect(names(base)).toContain('aggregate_transactions');
    expect(names(new Set(['ai_chat', 'wealth_management']))).toEqual(expect.arrayContaining(['get_investments', 'get_financings']));
  });
});

describe('ToolExecutor', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const finance = { post: jest.fn() };

  const makeExecutor = (over: { maxResultBytes?: number; features?: string[] } = {}) =>
    new ToolExecutor({
      userId,
      scope: 'family',
      tools: buildToolsFor({ features: new Set(over.features ?? ['wealth_management']) }),
      clients: { finance: finance as unknown as ToolsHttpClient },
      maxResultBytes: over.maxResultBytes ?? 6000,
    });

  beforeEach(() => {
    jest.resetAllMocks();
    finance.post.mockResolvedValue({ totals: { expenses: 10 } });
  });

  it('injeta userId e scope reais e devolve o resultado como JSON', async () => {
    const executor = makeExecutor();
    const result = await executor.execute({ id: 'c1', name: 'aggregate_transactions', args: { groupBy: 'category', category: 'Mercado' } });

    expect(result).toEqual({ content: '{"totals":{"expenses":10}}', isError: false });
    // Sem period: o core decide (mês atual, ou "custom" se vierem datas).
    expect(finance.post).toHaveBeenCalledWith('/internal/ai-tools/transactions/aggregate', {
      groupBy: 'category',
      category: 'Mercado',
      topN: 10,
      compareWithPreviousPeriod: false,
      userId,
      scope: 'family',
    });
    expect(executor.trace).toEqual([expect.objectContaining({ tool: 'aggregate_transactions', ok: true, args: { groupBy: 'category', category: 'Mercado' } })]);
  });

  it('roteia as ferramentas de patrimônio para o core-finance-service', async () => {
    await makeExecutor().execute({ id: 'c1', name: 'get_investments', args: {} });
    expect(finance.post).toHaveBeenCalledWith('/internal/ai-tools/investments', { groupBy: 'type', userId, scope: 'family' });
  });

  it('recusa ferramenta fora da lista permitida, sem chamar nenhum serviço', async () => {
    const executor = makeExecutor({ features: [] });

    expect(executor.has('get_investments')).toBe(false);
    const result = await executor.execute({ id: 'c1', name: 'get_investments', args: {} });
    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content).error).toContain('não disponível');
    expect((await executor.execute({ id: 'c2', name: 'drop_table', args: {} })).isError).toBe(true);
    expect(finance.post).not.toHaveBeenCalled();
    expect(executor.trace.every((entry) => !entry.ok)).toBe(true);
  });

  it('recusa userId/scope e campos desconhecidos nos argumentos, e devolve o motivo ao modelo', async () => {
    const executor = makeExecutor();

    const spoof = await executor.execute({ id: 'c1', name: 'get_goals', args: { userId: 'outro-usuario', scope: 'family' } });
    expect(spoof.isError).toBe(true);
    expect(JSON.parse(spoof.content).error).toContain('Argumentos inválidos para get_goals');

    const wrong = await executor.execute({ id: 'c2', name: 'search_transactions', args: { limit: 999, period: 'ontem' } });
    expect(wrong.isError).toBe(true);
    expect(JSON.parse(wrong.content).error).toContain('limit');

    expect((await executor.execute({ id: 'c3', name: 'get_goals', args: 'texto' as unknown })).isError).toBe(true);
    expect((await executor.execute({ id: 'c4', name: 'get_accounts', args: undefined })).isError).toBe(false);
    expect(finance.post).toHaveBeenCalledTimes(1);
  });

  it('chamada idêntica no turno reaproveita o resultado, sem nova consulta', async () => {
    const executor = makeExecutor();
    await executor.execute({ id: 'c1', name: 'get_budgets_status', args: { month: 3, year: 2026 } });
    await executor.execute({ id: 'c2', name: 'get_budgets_status', args: { year: 2026, month: 3 } });
    await executor.execute({ id: 'c3', name: 'get_budgets_status', args: { month: 4, year: 2026 } });

    expect(finance.post).toHaveBeenCalledTimes(2);
    expect(executor.trace[1]).toMatchObject({ cached: true, ok: true });
  });

  it('escopo recusado (403) aborta o turno em vez de virar erro de ferramenta', async () => {
    finance.post.mockRejectedValue(new ToolHttpError(403, 'Este usuário não faz parte do seu grupo familiar.'));

    await expect(makeExecutor().execute({ id: 'c1', name: 'get_accounts', args: {} })).rejects.toThrow(ChatScopeForbiddenError);
  });

  it('erro 400 mostra a mensagem ao modelo; outros erros viram mensagem genérica e não entram no cache', async () => {
    const executor = makeExecutor();

    finance.post.mockRejectedValueOnce(new ToolHttpError(400, 'Período "custom" exige "from" e "to".'));
    expect(JSON.parse((await executor.execute({ id: 'c1', name: 'get_accounts', args: {} })).content).error).toContain('exige');

    finance.post.mockRejectedValueOnce(new ToolHttpError(500, 'boom interno'));
    const failed = await executor.execute({ id: 'c2', name: 'get_accounts', args: {} });
    expect(JSON.parse(failed.content).error).toBe('Não foi possível consultar os dados agora.');
    expect(failed.content).not.toContain('boom');

    finance.post.mockRejectedValueOnce(new Error('rede caiu'));
    expect((await executor.execute({ id: 'c3', name: 'get_accounts', args: {} })).isError).toBe(true);

    // erros não ficam em cache: a mesma chamada tenta de novo e funciona
    expect((await executor.execute({ id: 'c4', name: 'get_accounts', args: {} })).isError).toBe(false);
    expect(finance.post).toHaveBeenCalledTimes(4);
  });

  it('reduz resultados grandes ao orçamento de bytes', async () => {
    finance.post.mockResolvedValue({ items: Array.from({ length: 300 }, (_, i) => ({ description: `compra ${i}`, amount: i })) });

    const result = await makeExecutor({ maxResultBytes: 1000 }).execute({ id: 'c1', name: 'search_transactions', args: {} });

    expect(Buffer.byteLength(result.content)).toBeLessThanOrEqual(1000);
    expect(JSON.parse(result.content).truncated).toBe(true);
  });
});
