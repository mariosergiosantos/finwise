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
