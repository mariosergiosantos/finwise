import type { ExistingCategory } from '../../lib/ai-service.client';

type CategoryTarget = { parent: string; sub?: string };

/**
 * Categorias da Pluggy -> categorias de sistema do FinWise, por prefixo do `categoryId`.
 * O nivel 1 cobre a arvore publicada na documentacao; so ha excecao de 4 digitos onde o id
 * e conhecido. VALIDAR contra GET /categories com credencial real: um prefixo errado aqui
 * nao quebra nada (a transacao fica sem categoria ou vai para a IA), mas classifica mal.
 * Transferencias (04, 05) ficam de fora de proposito. Investimentos (03) dependem do lancamento
 * (ver `investmentTarget`).
 */
const CATEGORY_MAP: Record<string, CategoryTarget> = {
  '0101': { parent: 'Receitas', sub: 'Salário/Pró-labore' },
  '01': { parent: 'Receitas' },
  '02': { parent: 'Financeiro', sub: 'Empréstimos/Parcelas' },
  '08': { parent: 'Compras' },
  '09': { parent: 'Lazer/Entretenimento', sub: 'Streaming (Netflix/Spotify)' },
  '10': { parent: 'Alimentação', sub: 'Supermercado' },
  '11': { parent: 'Alimentação', sub: 'Restaurante' },
  '12': { parent: 'Lazer/Entretenimento', sub: 'Viagens/Hospedagem' },
  '15': { parent: 'Outros', sub: 'Encargos/Impostos' },
  '16': { parent: 'Financeiro', sub: 'Taxas/Juros' },
  '17': { parent: 'Moradia' },
  '18': { parent: 'Saúde' },
  '19': { parent: 'Transporte' },
  '20': { parent: 'Financeiro', sub: 'Seguros' },
  '21': { parent: 'Lazer/Entretenimento' },
};

function normalize(name: string): string {
  return name
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export type ClassifiedTransaction = { type: 'CREDIT' | 'DEBIT'; description: string };

const INVESTMENTS_PREFIX = '03';
const PROCEEDS_PREFIX = '0306';
const REDEMPTION_DESCRIPTION = /resgate|^vencimento/i;
// Juros de COE e renda fixa (e o IR sobre eles) chegam da XP com a categoria de emprestimo.
export const INTEREST_PAYMENT_DESCRIPTION = /^(ir\s*-\s*)?pgto juros\b/i;
const INCOME_TAX_DESCRIPTION = /^(ir|irrf|iof)\b/i;

/** Aplicacao e saida; o que volta e resgate (principal) ou rendimento; imposto retido e encargo. */
function investmentTarget(pluggyCategoryId: string, { type, description }: ClassifiedTransaction): CategoryTarget {
  const isProceeds = pluggyCategoryId.startsWith(PROCEEDS_PREFIX);
  const text = description.trim();

  if (type === 'CREDIT') {
    return { parent: 'Receitas', sub: isProceeds && !REDEMPTION_DESCRIPTION.test(text) ? 'Dividendos/Rendimentos' : 'Resgate de investimento' };
  }
  return isProceeds || INCOME_TAX_DESCRIPTION.test(text)
    ? { parent: 'Outros', sub: 'Encargos/Impostos' }
    : { parent: 'Financeiro', sub: 'Investimentos' };
}

export function resolvePluggyCategory(
  pluggyCategoryId: string | null | undefined,
  categories: ExistingCategory[],
  transaction?: ClassifiedTransaction,
): { categoryId: string; subCategoryId: string | null } | null {
  if (!pluggyCategoryId) return null;

  const isInterest = transaction !== undefined && INTEREST_PAYMENT_DESCRIPTION.test(transaction.description.trim());
  const target = isInterest || pluggyCategoryId.startsWith(INVESTMENTS_PREFIX)
    ? transaction && investmentTarget(isInterest ? PROCEEDS_PREFIX : pluggyCategoryId, transaction)
    : CATEGORY_MAP[pluggyCategoryId.slice(0, 4)] ?? CATEGORY_MAP[pluggyCategoryId.slice(0, 2)];
  if (!target) return null;

  const parent = categories.find((category) => !category.parent_id && normalize(category.name) === normalize(target.parent));
  if (!parent) return null;

  const sub = target.sub
    ? categories.find((category) => category.parent_id === parent.id && normalize(category.name) === normalize(target.sub as string))
    : undefined;

  return { categoryId: parent.id, subCategoryId: sub?.id ?? null };
}
