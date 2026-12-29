/** Categorias de sistema que recebem o dinheiro que vai para um investimento e o que volta dele. */
export const INVESTMENT_CATEGORY = {
  contribution: { name: 'Investimentos', parent: 'Financeiro' },
  withdrawal: { name: 'Resgate de investimento', parent: 'Receitas' },
};

const NAMES = Object.values(INVESTMENT_CATEGORY).map(({ name }) => name);

/** Aplicacao ou resgate. Rendimento tem outra categoria: e receita de verdade. */
export function isInvestmentCategory(subCategory: { name: string; isSystem: boolean } | null | undefined): boolean {
  return Boolean(subCategory?.isSystem && NAMES.includes(subCategory.name));
}
