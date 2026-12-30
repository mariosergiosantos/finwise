import { resolvePluggyCategory } from './pluggy-category-map';

const categories = [
  { id: 'alimentacao', name: 'Alimentação', parent_id: null },
  { id: 'supermercado', name: 'Supermercado', parent_id: 'alimentacao' },
  { id: 'restaurante', name: 'Restaurante', parent_id: 'alimentacao' },
  { id: 'transporte', name: 'Transporte', parent_id: null },
  { id: 'receitas', name: 'Receitas', parent_id: null },
  { id: 'salario', name: 'Salário/Pró-labore', parent_id: 'receitas' },
];

describe('resolvePluggyCategory', () => {
  it('resolve subcategoria e categoria pai pelo nivel 1 da Pluggy', () => {
    expect(resolvePluggyCategory('10000000', categories)).toEqual({
      categoryId: 'alimentacao',
      subCategoryId: 'supermercado',
    });
  });

  it('prefere o mapeamento mais especifico', () => {
    expect(resolvePluggyCategory('01010000', categories)).toEqual({
      categoryId: 'receitas',
      subCategoryId: 'salario',
    });
  });

  it('usa so a categoria pai quando nao ha subcategoria mapeada', () => {
    expect(resolvePluggyCategory('19050000', categories)).toEqual({
      categoryId: 'transporte',
      subCategoryId: null,
    });
  });

  it('cai para a categoria pai quando a subcategoria foi removida pelo admin', () => {
    const semSupermercado = categories.filter((category) => category.id !== 'supermercado');

    expect(resolvePluggyCategory('10000000', semSupermercado)).toEqual({
      categoryId: 'alimentacao',
      subCategoryId: null,
    });
  });

  it('devolve null para id desconhecido, sem chutar categoria', () => {
    expect(resolvePluggyCategory('99000000', categories)).toBeNull();
  });

  it('devolve null sem categoria da Pluggy, caso comum sem o recurso de enriquecimento', () => {
    expect(resolvePluggyCategory(null, categories)).toBeNull();
    expect(resolvePluggyCategory(undefined, categories)).toBeNull();
  });

  it('devolve null quando a categoria mapeada nao existe mais', () => {
    expect(resolvePluggyCategory('21000000', categories)).toBeNull();
  });
});

describe('resolvePluggyCategory: investimentos (03)', () => {
  const tree = [
    { id: 'receitas', name: 'Receitas', parent_id: null },
    { id: 'dividendos', name: 'Dividendos/Rendimentos', parent_id: 'receitas' },
    { id: 'resgate', name: 'Resgate de investimento', parent_id: 'receitas' },
    { id: 'financeiro', name: 'Financeiro', parent_id: null },
    { id: 'investimentos', name: 'Investimentos', parent_id: 'financeiro' },
    { id: 'outros', name: 'Outros', parent_id: null },
    { id: 'encargos', name: 'Encargos/Impostos', parent_id: 'outros' },
  ];
  const resolve = (id: string, type: 'CREDIT' | 'DEBIT', description: string) =>
    resolvePluggyCategory(id, tree, { type, description })?.subCategoryId;

  it.each([
    ['03000000', 'DEBIT', 'Saida APLICACAO COFRINHOS', 'investimentos'],
    ['03070000', 'DEBIT', 'PLANO PREV PRIVADA', 'investimentos'],
    ['03000000', 'CREDIT', 'Entrada RESGATE COFRINHOS', 'resgate'],
    ['03060000', 'CREDIT', 'Vencimento CDB420 | CDB BANCO', 'resgate'],
    ['03060000', 'CREDIT', 'Rendimentos REND PAGO APLIC AUT', 'dividendos'],
    ['03060000', 'CREDIT', 'Credito Ref. Taxa de Remuneracao BTC', 'dividendos'],
    ['03060000', 'DEBIT', 'IR - Vencimento CDB420', 'encargos'],
    ['03030000', 'DEBIT', 'IRRF S/RESGATE FUNDOS', 'encargos'],
  ] as const)('%s %s "%s" vira %s', (id, type, description, expected) => {
    expect(resolve(id, type, description)).toBe(expected);
  });

  it('sem os dados do lancamento nao adivinha', () => {
    expect(resolvePluggyCategory('03000000', tree)).toBeNull();
  });
});

describe('juros de renda fixa e COE que o banco manda como empréstimo', () => {
  const all = [
    ...categories,
    { id: 'dividendos', name: 'Dividendos/Rendimentos', parent_id: 'receitas' },
    { id: 'outros', name: 'Outros', parent_id: null },
    { id: 'impostos', name: 'Encargos/Impostos', parent_id: 'outros' },
    { id: 'financeiro', name: 'Financeiro', parent_id: null },
    { id: 'emprestimos', name: 'Empréstimos/Parcelas', parent_id: 'financeiro' },
  ];

  it.each([
    ['CREDIT' as const, 'Pgto Juros XP0000ABCDE | COE BANCO XP S.A. - OUT/2033', 'dividendos'],
    ['DEBIT' as const, 'IR - Pgto Juros XP0000ABCDE | COE BANCO XP S.A. - OUT/2033', 'impostos'],
    ['DEBIT' as const, 'Parcela emprestimo', 'emprestimos'],
    ['CREDIT' as const, 'Credito de emprestimo', 'emprestimos'],
  ])('%s "%s" -> %s', (type, description, expected) => {
    expect(resolvePluggyCategory('02000000', all, { type, description })?.subCategoryId).toBe(expected);
  });
});
