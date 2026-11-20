import {
  LEARN_HELP,
  formatRuleLearningReport,
  parseLearnArgs,
  parseLearnUndoFile,
  planRuleLearning,
  type LearnRow,
} from './category-rule-learning';

function row(overrides: Partial<LearnRow> & { id: string }): LearnRow {
  return {
    merchantKey: 'amazon',
    type: 'expense',
    description: 'AMAZON BR',
    categoryId: 'c-compras',
    subCategoryId: 's-market',
    ...overrides,
  };
}

const plan = (seed: string[], rows: LearnRow[], existing: string[] = []) =>
  planRuleLearning(new Set(seed), rows, new Set(existing));

describe('planRuleLearning', () => {
  it('cria uma regra por estabelecimento quando todas as linhas concordam', () => {
    const result = plan(['t1'], [row({ id: 't1' }), row({ id: 't2' }), row({ id: 't3' })]);
    expect(result.rules).toEqual([
      { merchantKey: 'amazon', type: 'expense', categoryId: 'c-compras', subCategoryId: 's-market', rows: 3, sample: 'AMAZON BR' },
    ]);
  });

  it('só parte dos estabelecimentos que o backfill tocou (as outras linhas servem de contraprova)', () => {
    const result = plan(['t1'], [row({ id: 't1' }), row({ id: 'x1', merchantKey: 'uber', categoryId: 'c-t', subCategoryId: 's-uber' })]);
    expect(result.rules.map((r) => r.merchantKey)).toEqual(['amazon']);
  });

  it('chave e tipo são independentes (PIX recebido e enviado do mesmo nome)', () => {
    const result = plan(['t1', 't2'], [
      row({ id: 't1', merchantKey: 'pix joao', type: 'income', subCategoryId: 's-recebido' }),
      row({ id: 't2', merchantKey: 'pix joao', type: 'expense', subCategoryId: 's-enviado' }),
    ]);
    expect(result.rules).toHaveLength(2);
  });

  it('não cria regra quando as linhas do estabelecimento discordam (o usuário escolheu outra)', () => {
    const result = plan(['t1'], [row({ id: 't1' }), row({ id: 't2', subCategoryId: 's-eletronicos' })]);
    expect(result.rules).toEqual([]);
    expect(result.skipped.conflito).toBe(1);
  });

  it('não sobrescreve regra que já existe', () => {
    const result = plan(['t1'], [row({ id: 't1' })], ['expense|amazon']);
    expect(result.rules).toEqual([]);
    expect(result.skipped.ja_tem_regra).toBe(1);
  });

  it('ignora linhas sem chave de estabelecimento ou sem categoria', () => {
    const result = plan(['t1', 't2'], [
      row({ id: 't1', merchantKey: null }),
      row({ id: 't2', merchantKey: '' }),
      row({ id: 't3', merchantKey: 'sem cat', categoryId: null, subCategoryId: null }),
    ]);
    expect(result.rules).toEqual([]);
    expect(result.skipped.sem_chave).toBe(2);

    const noCategory = plan(['t3'], [row({ id: 't3', merchantKey: 'sem cat', categoryId: null, subCategoryId: null })]);
    expect(noCategory.skipped.sem_categoria).toBe(1);
  });

  it('chave de uma palavra vinda de descrição com "*" é fraca (o prefixo foi apagado) e não vira regra', () => {
    const result = plan(['t1', 't2', 't3'], [
      row({ id: 't1', merchantKey: 'pending', description: 'UBER * PENDING' }),
      row({ id: 't2', merchantKey: 'trip', description: 'UBER* TRIP' }),
      row({ id: 't3', merchantKey: 'pandora', description: 'PANDORA' }),
    ]);
    expect(result.rules.map((r) => r.merchantKey)).toEqual(['pandora']);
    expect(result.skipped.chave_fraca).toBe(2);
  });

  it('chave com mais de uma palavra vale mesmo vindo de descrição com "*"', () => {
    const result = plan(['t1'], [row({ id: 't1', merchantKey: 'rest do ze', description: 'PAG*REST DO ZE' })]);
    expect(result.rules).toHaveLength(1);
  });

  it('regra sem subcategoria também vale quando todas concordam', () => {
    const result = plan(['t1'], [row({ id: 't1', subCategoryId: null }), row({ id: 't2', subCategoryId: null })]);
    expect(result.rules[0]).toMatchObject({ categoryId: 'c-compras', subCategoryId: null });
  });
});

describe('formatRuleLearningReport', () => {
  const result = plan(['t1'], [row({ id: 't1' }), row({ id: 't2' })]);

  it('dry-run lista as regras e avisa que nada foi gravado', () => {
    const report = formatRuleLearningReport(result, { apply: false });
    expect(report).toContain('DRY-RUN');
    expect(report).toContain('Regras a criar: 1');
    expect(report).toContain('amazon');
    expect(report).toContain('chave fraca');
  });

  it('aplicado não traz o aviso de dry-run', () => {
    expect(formatRuleLearningReport(result, { apply: true })).not.toContain('DRY-RUN');
  });
});

describe('parseLearnArgs', () => {
  it('lê usuário, arquivos de origem repetidos e --apply', () => {
    expect(parseLearnArgs(['--user', 'u1', '--from', 'a.json', '--from', 'b.json', '--apply'])).toEqual({
      userId: 'u1', from: ['a.json', 'b.json'], apply: true, undoFile: undefined,
    });
  });

  it('exige usuário e ao menos um arquivo de origem', () => {
    expect(() => parseLearnArgs([])).toThrow('--user');
    expect(() => parseLearnArgs(['--user', 'u1'])).toThrow('--from');
  });

  it('--undo dispensa o resto', () => {
    expect(parseLearnArgs(['--undo', 'regras.json']).undoFile).toBe('regras.json');
  });

  it('rejeita opção desconhecida e valor ausente; a ajuda cita as opções', () => {
    expect(() => parseLearnArgs(['--user', 'u1', '--foo'])).toThrow('--foo');
    expect(() => parseLearnArgs(['--user'])).toThrow('--user');
    expect(LEARN_HELP).toContain('--from');
  });
});

describe('parseLearnUndoFile', () => {
  const valid = {
    version: 1,
    userId: 'u1',
    rules: [{ merchantKey: 'amazon', type: 'expense', categoryId: 'c', subCategoryId: null }],
  };

  it('aceita o arquivo gerado pelo --apply', () => {
    expect(parseLearnUndoFile(JSON.stringify(valid)).rules).toHaveLength(1);
  });

  it('rejeita JSON inválido e formato inesperado', () => {
    expect(() => parseLearnUndoFile('x')).toThrow('inválido');
    expect(() => parseLearnUndoFile(JSON.stringify({ version: 1, userId: 'u', rules: [{ type: 'x' }] }))).toThrow('inválido');
  });
});
