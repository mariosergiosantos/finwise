import {
  BACKFILL_HELP,
  formatBackfillReport,
  parseBackfillArgs,
  parseUndoFile,
  planCategoryBackfill,
  type BackfillRow,
  type SystemCategory,
} from './category-backfill';

const CATEGORIES: SystemCategory[] = [
  { id: 'c-pix', name: 'PIX e Transferências', parentId: null },
  { id: 's-enviado', name: 'Enviado a pessoas', parentId: 'c-pix' },
  { id: 's-recebido', name: 'Recebido de pessoas', parentId: 'c-pix' },
  { id: 'c-rec', name: 'Receitas', parentId: null },
  { id: 's-vendas', name: 'Vendas/Reembolso', parentId: 'c-rec' },
  { id: 'c-outros', name: 'Outros', parentId: null },
  { id: 's-nc', name: 'Não Classificado', parentId: 'c-outros' },
  { id: 's-nc-antigo', name: 'Outros/Não Classificado', parentId: 'c-outros' },
  { id: 's-encargos', name: 'Encargos/Impostos', parentId: 'c-outros' },
  { id: 'c-compras', name: 'Compras', parentId: null },
  { id: 's-market', name: 'Marketplace/Lojas online', parentId: 'c-compras' },
  { id: 's-roupas', name: 'Roupas/Acessórios', parentId: 'c-compras' },
  { id: 'c-assin', name: 'Assinaturas', parentId: null },
  { id: 's-soft', name: 'Software/IA/Nuvem', parentId: 'c-assin' },
  { id: 'c-entre', name: 'Entre contas próprias', parentId: null },
  { id: 's-fatura', name: 'Pagamento de fatura do cartão', parentId: 'c-entre' },
  { id: 's-transf', name: 'Transferência entre contas', parentId: 'c-entre' },
  { id: 's-emprestimo', name: 'Empréstimos/Parcelas', parentId: 'c-outros' },
  { id: 'c-alim', name: 'Alimentação', parentId: null },
  { id: 's-super', name: 'Supermercado', parentId: 'c-alim' },
];

function row(overrides: Partial<BackfillRow> & { id: string; description: string }): BackfillRow {
  return {
    type: 'expense',
    categoryId: null,
    subCategoryId: null,
    categorySource: null,
    categoryConfidence: null,
    categoryLockedAt: null,
    excludedFromTotals: false,
    transferGroupId: null,
    goalContributionId: null,
    ...overrides,
  };
}

const plan = (rows: BackfillRow[], ownerNames: string[] = []) => planCategoryBackfill(rows, CATEGORIES, { ownerNames });

describe('planCategoryBackfill', () => {
  it('categoriza o que está sem categoria', () => {
    const result = plan([row({ id: 't1', description: 'PIX ENVIADO ANGELA MARIA' })]);
    expect(result.changes).toEqual([
      expect.objectContaining({ id: 't1', to: { categoryId: 'c-pix', subCategoryId: 's-enviado' }, target: 'PIX e Transferências > Enviado a pessoas' }),
    ]);
  });

  it('troca o fallback "Não Classificado" (novo ou antigo) pelo destino', () => {
    const result = plan([
      row({ id: 't1', description: 'AMAZON BR', categoryId: 'c-outros', subCategoryId: 's-nc', categorySource: 'ai' }),
      row({ id: 't2', description: 'SHOPEE', categoryId: 'c-outros', subCategoryId: 's-nc-antigo', categorySource: 'ai' }),
      row({ id: 't3', description: 'SHEIN', categoryId: 'c-outros', subCategoryId: null, categorySource: 'ai' }),
    ]);
    expect(result.changes.map((c) => c.id)).toEqual(['t1', 't2', 't3']);
    expect(result.changes[0].from).toMatchObject({ categoryId: 'c-outros', subCategoryId: 's-nc', categorySource: 'ai' });
  });

  it('completa a subcategoria quando o pai já é o do destino', () => {
    const result = plan([row({ id: 't1', description: 'AMAZON MARKETPLACE', categoryId: 'c-compras', categorySource: 'provider' })]);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].to).toEqual({ categoryId: 'c-compras', subCategoryId: 's-market' });
  });

  it('PIX recebido sai de Vendas/Reembolso; ChatGPT sai de Encargos/Impostos', () => {
    const result = plan([
      row({ id: 't1', type: 'income', description: 'PIX RECEBIDO JOAO SILVA', categoryId: 'c-rec', subCategoryId: 's-vendas', categorySource: 'ai' }),
      row({ id: 't2', description: 'OPENAI *CHATGPT', categoryId: 'c-outros', subCategoryId: 's-encargos', categorySource: 'ai' }),
    ]);
    expect(result.changes.map((c) => c.target)).toEqual([
      'PIX e Transferências > Recebido de pessoas',
      'Assinaturas > Software/IA/Nuvem',
    ]);
  });

  it('não mexe em categoria já escolhida que não é fallback nem está na lista "from"', () => {
    const result = plan([row({ id: 't1', description: 'AMAZON BR', categoryId: 'c-alim', subCategoryId: 's-super', categorySource: 'ai' })]);
    expect(result.changes).toEqual([]);
    expect(result.skipped.ja_categorizada).toBe(1);
  });

  it('respeita o que o usuário decidiu e o que não é gasto/receita normal', () => {
    const result = plan([
      row({ id: 'u1', description: 'PIX ENVIADO ANGELA', categorySource: 'user' }),
      row({ id: 'u2', description: 'PIX ENVIADO ANGELA', categoryLockedAt: new Date() }),
      row({ id: 'u3', description: 'PIX ENVIADO ANGELA', excludedFromTotals: true }),
      row({ id: 'u4', description: 'PIX ENVIADO ANGELA', transferGroupId: 'g1' }),
      row({ id: 'u5', description: 'PIX ENVIADO ANGELA', goalContributionId: 'm1' }),
    ]);
    expect(result.changes).toEqual([]);
    expect(result.skipped.protegida).toBe(5);
  });

  it('pagamento de fatura entra mesmo fora dos totais (é o motivo da exclusão) e sai de Empréstimos/Parcelas', () => {
    const result = plan([
      row({ id: 't1', description: 'Pagamento de fatura Fatura Paga', categoryId: 'c-outros', subCategoryId: 's-emprestimo', excludedFromTotals: true, categorySource: 'ai' }),
      row({ id: 't2', type: 'income', description: 'Pagamento recebido', categoryId: 'c-rec', subCategoryId: 's-vendas', excludedFromTotals: true, categorySource: 'ai' }),
    ]);
    expect(result.changes.map((c) => c.target)).toEqual([
      'Entre contas próprias > Pagamento de fatura do cartão',
      'Entre contas próprias > Pagamento de fatura do cartão',
    ]);
    expect(result.skipped.protegida).toBe(0);
  });

  it('a escolha do usuário continua valendo até para pagamento de fatura', () => {
    const result = plan([row({ id: 't1', description: 'PAGAMENTO DE FATURA', excludedFromTotals: true, categorySource: 'user' })]);
    expect(result.changes).toEqual([]);
    expect(result.skipped.protegida).toBe(1);
  });

  it('PIX com o nome do titular (--owner) vai para "Transferência entre contas", mesmo fora dos totais', () => {
    const result = plan([
      row({ id: 't1', description: 'PIX ENVIADO MARIO SERGIO ALM' }),
      row({ id: 't2', type: 'income', description: 'PIX RECEBIDO MARIO SERGIO', categoryId: 'c-rec', subCategoryId: 's-vendas', excludedFromTotals: true, categorySource: 'ai' }),
    ], ['Mario Sérgio Almeida']);
    expect(result.changes.map((c) => c.target)).toEqual([
      'Entre contas próprias > Transferência entre contas',
      'Entre contas próprias > Transferência entre contas',
    ]);
  });

  it('conta o que já está no destino e o que ficou sem palpite', () => {
    const result = plan([
      row({ id: 't1', description: 'PIX ENVIADO ANGELA', categoryId: 'c-pix', subCategoryId: 's-enviado' }),
      row({ id: 't2', description: 'PADARIA DO BAIRRO' }),
    ]);
    expect(result.skipped).toMatchObject({ ja_no_destino: 1, sem_palpite: 1 });
  });

  it('sem a categoria de destino no banco (migration não rodou) não inventa nada', () => {
    const result = planCategoryBackfill(
      [row({ id: 't1', description: 'PIX ENVIADO ANGELA' })],
      CATEGORIES.filter((c) => c.id !== 's-enviado'),
      {},
    );
    expect(result.changes).toEqual([]);
    expect(result.skipped.categoria_ausente).toBe(1);
  });
});

describe('formatBackfillReport', () => {
  it('resume por destino com amostras e o que foi pulado', () => {
    const result = plan([
      row({ id: 't1', description: 'PIX ENVIADO ANGELA' }),
      row({ id: 't2', description: 'PIX ENVIADO BRUNA' }),
      row({ id: 't3', description: 'PADARIA' }),
    ]);
    const report = formatBackfillReport(result, { apply: false });
    expect(report).toContain('DRY-RUN');
    expect(report).toContain('PIX e Transferências > Enviado a pessoas: 2');
    expect(report).toContain('PIX ENVIADO ANGELA');
    expect(report).toContain('sem palpite: 1');
    expect(formatBackfillReport(result, { apply: true })).not.toContain('DRY-RUN');
  });
});

describe('parseBackfillArgs', () => {
  it('lê usuário, titular repetido e --apply', () => {
    expect(parseBackfillArgs(['--user', 'u1', '--owner', 'Ana Lima', '--owner', 'Ana L', '--apply'])).toEqual({
      userId: 'u1', all: false, apply: true, ownerNames: ['Ana Lima', 'Ana L'], undoFile: undefined,
    });
  });

  it('exige --user ou --all (nunca roda no banco inteiro por engano)', () => {
    expect(() => parseBackfillArgs([])).toThrow('--user');
    expect(parseBackfillArgs(['--all']).all).toBe(true);
    expect(() => parseBackfillArgs(['--all', '--user', 'u1'])).toThrow('--user');
  });

  it('--undo dispensa usuário', () => {
    expect(parseBackfillArgs(['--undo', 'arq.json']).undoFile).toBe('arq.json');
  });

  it('rejeita opção desconhecida e valor ausente', () => {
    expect(() => parseBackfillArgs(['--user', 'u1', '--foo'])).toThrow('--foo');
    expect(() => parseBackfillArgs(['--user'])).toThrow('--user');
  });

  it('a ajuda cita as opções', () => {
    expect(BACKFILL_HELP).toContain('--apply');
    expect(BACKFILL_HELP).toContain('--owner');
  });
});

describe('parseUndoFile', () => {
  const valid = {
    version: 1,
    changes: [{
      id: 't1',
      from: { categoryId: null, subCategoryId: null, categorySource: null, categoryConfidence: null },
      to: { categoryId: 'c-pix', subCategoryId: 's-enviado' },
    }],
  };

  it('aceita o arquivo gerado pelo --apply', () => {
    expect(parseUndoFile(JSON.stringify(valid)).changes).toHaveLength(1);
  });

  it('rejeita JSON inválido e formato inesperado', () => {
    expect(() => parseUndoFile('não é json')).toThrow('inválido');
    expect(() => parseUndoFile(JSON.stringify({ version: 2, changes: [] }))).toThrow('inválido');
    expect(() => parseUndoFile(JSON.stringify({ version: 1, changes: [{ id: 1 }] }))).toThrow('inválido');
  });
});
