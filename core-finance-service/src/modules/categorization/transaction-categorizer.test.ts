import { TransactionCategorizer } from './transaction-categorizer';

const categories = [
  { id: 'cat-alim', name: 'Alimentação', parent_id: null, transaction_type: 'expense' as const },
  { id: 'sub-padaria', name: 'Café/Padaria', parent_id: 'cat-alim', transaction_type: 'expense' as const },
  { id: 'cat-outros', name: 'Outros', parent_id: null, transaction_type: null },
];

function build(over: { access?: boolean | Error; rules?: Map<string, unknown>; ai?: jest.Mock } = {}) {
  const deps = {
    rules: {
      resolveMany: jest.fn().mockResolvedValue(over.rules ?? new Map()),
      touch: jest.fn().mockResolvedValue(undefined),
      upsert: jest.fn().mockResolvedValue(undefined),
    },
    ai: { categorize: over.ai ?? jest.fn().mockResolvedValue([]) },
    gate: {
      hasFeatureAccess: over.access instanceof Error
        ? jest.fn().mockRejectedValue(over.access)
        : jest.fn().mockResolvedValue(over.access ?? true),
    },
  };
  return { categorizer: new TransactionCategorizer(deps as never), deps };
}

const padaria = { description: 'PAG*PADARIA 03/12', amount: 800, type: 'expense' as const };
const rule = { id: 'r1', merchantKey: 'padaria', type: 'expense', categoryId: 'cat-alim', subCategoryId: 'sub-padaria' };

describe('hasAccess', () => {
  it('consulta o recurso ai_categorization', async () => {
    const { categorizer, deps } = build();
    expect(await categorizer.hasAccess('u1')).toBe(true);
    expect(deps.gate.hasFeatureAccess).toHaveBeenCalledWith('u1', 'ai_categorization');
  });

  it('billing fora do ar = sem acesso (nunca grava nem consulta regra)', async () => {
    const { categorizer } = build({ access: new Error('billing down') });
    expect(await categorizer.hasAccess('u1')).toBe(false);
  });
});

describe('resolveRules', () => {
  it('aplica a regra do estabelecimento pelo tipo e registra o uso', async () => {
    const { categorizer, deps } = build({ rules: new Map([['expense|padaria', rule]]) });

    const hits = await categorizer.resolveRules('u1', [padaria], categories);

    expect(deps.rules.resolveMany).toHaveBeenCalledWith('u1', [{ merchantKey: 'padaria', type: 'expense' }]);
    expect(hits.get(0)).toEqual({
      categoryId: 'cat-alim', categoryName: 'Alimentação', subCategoryId: 'sub-padaria', subCategoryName: 'Café/Padaria',
      confidence: 1, source: 'rule',
    });
    expect(deps.rules.touch).toHaveBeenCalledWith(['r1']);
  });

  it('regra de outro tipo não casa', async () => {
    const { categorizer } = build({ rules: new Map([['expense|padaria', rule]]) });
    expect((await categorizer.resolveRules('u1', [{ ...padaria, type: 'income' }], categories)).size).toBe(0);
  });

  it('ignora regra cuja categoria o usuário não enxerga mais (oculta ou apagada)', async () => {
    const { categorizer, deps } = build({ rules: new Map([['expense|padaria', rule]]) });

    const hits = await categorizer.resolveRules('u1', [padaria], [categories[2]]);

    expect(hits.size).toBe(0);
    expect(deps.rules.touch).toHaveBeenCalledWith([]);
  });

  it('regra sem subcategoria devolve só a categoria', async () => {
    const { categorizer } = build({ rules: new Map([['expense|padaria', { ...rule, subCategoryId: null }]]) });
    const hit = (await categorizer.resolveRules('u1', [padaria], categories)).get(0);
    expect(hit).toMatchObject({ categoryId: 'cat-alim', subCategoryId: undefined });
  });

  it('sem acesso ao recurso não consulta regras', async () => {
    const { categorizer, deps } = build({ access: false });
    expect((await categorizer.resolveRules('u1', [padaria], categories)).size).toBe(0);
    expect(deps.rules.resolveMany).not.toHaveBeenCalled();
  });

  it('lista vazia e lote sem regras não fazem nada', async () => {
    const { categorizer, deps } = build();
    expect((await categorizer.resolveRules('u1', [], categories)).size).toBe(0);
    expect((await categorizer.resolveRules('u1', [padaria], categories)).size).toBe(0);
    expect(deps.rules.touch).not.toHaveBeenCalled();
  });

  it('falha ao registrar o uso não afeta o resultado', async () => {
    const { categorizer, deps } = build({ rules: new Map([['expense|padaria', rule]]) });
    deps.rules.touch.mockRejectedValue(new Error('db'));
    expect((await categorizer.resolveRules('u1', [padaria], categories)).size).toBe(1);
  });
});

describe('categorize', () => {
  it('lista vazia não chama nada', async () => {
    const { categorizer, deps } = build();
    expect(await categorizer.categorize('u1', [], categories)).toEqual([]);
    expect(deps.gate.hasFeatureAccess).not.toHaveBeenCalled();
  });

  it('sem acesso devolve Outros com a sub e sem origem, sem chamar a IA', async () => {
    const { categorizer, deps } = build({ access: false });

    expect(await categorizer.categorize('u1', [padaria], categories)).toEqual([
      { categoryName: 'Outros', subCategoryName: 'Outros/Não Classificado', confidence: 0, source: null },
    ]);
    expect(deps.ai.categorize).not.toHaveBeenCalled();
  });

  it('regra resolve sem IA; o restante vai à IA com os índices preservados', async () => {
    const ai = jest.fn().mockResolvedValue([
      { categoryId: 'cat-outros', categoryName: 'Outros', subCategoryId: 'x', subCategoryName: 'N', confidence: 0.4 },
    ]);
    const { categorizer } = build({ rules: new Map([['expense|padaria', rule]]), ai });
    const loja = { description: 'LOJA QUALQUER', amount: 100, type: 'income' as const, date: '2026-01-01' };

    const result = await categorizer.categorize('u1', [loja, padaria], categories);

    expect(ai).toHaveBeenCalledWith('u1', [{ description: 'LOJA QUALQUER', amount: 100, type: 'income', date: '2026-01-01' }], categories);
    expect(result[0]).toMatchObject({ categoryId: 'cat-outros', confidence: 0.4, source: 'ai' });
    expect(result[1]).toMatchObject({ categoryId: 'cat-alim', source: 'rule' });
  });

  it('IA que devolve menos itens que o pedido vira Outros com origem ai', async () => {
    const { categorizer } = build({ ai: jest.fn().mockResolvedValue([]) });
    expect(await categorizer.categorize('u1', [padaria], categories)).toEqual([
      { categoryName: 'Outros', subCategoryName: 'Outros/Não Classificado', confidence: 0, source: 'ai' },
    ]);
  });

  it('tudo resolvido por regra não chama a IA', async () => {
    const { categorizer, deps } = build({ rules: new Map([['expense|padaria', rule]]) });
    await categorizer.categorize('u1', [padaria], categories);
    expect(deps.ai.categorize).not.toHaveBeenCalled();
  });
});

describe('learn', () => {
  const input = { description: 'PAG*PADARIA 03/12', type: 'expense' as const, categoryId: 'cat-alim', subCategoryId: 'sub-padaria' };

  it('grava a regra pela chave do estabelecimento', async () => {
    const { categorizer, deps } = build();

    expect(await categorizer.learn('u1', input)).toEqual({ merchantKey: 'padaria' });
    expect(deps.rules.upsert).toHaveBeenCalledWith('u1', {
      merchantKey: 'padaria', type: 'expense', categoryId: 'cat-alim', subCategoryId: 'sub-padaria',
    });
  });

  it('sem chave utilizável não aprende', async () => {
    const { categorizer, deps } = build();
    expect(await categorizer.learn('u1', { ...input, description: '12/05' })).toBeNull();
    expect(deps.rules.upsert).not.toHaveBeenCalled();
  });

  it('plano sem o recurso não aprende', async () => {
    const { categorizer, deps } = build({ access: false });
    expect(await categorizer.learn('u1', input)).toBeNull();
    expect(deps.rules.upsert).not.toHaveBeenCalled();
  });
});
