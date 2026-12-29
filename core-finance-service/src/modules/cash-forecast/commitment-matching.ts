import { normalizeText } from '../../lib/refund-text';
import { dayDistance } from './forecast-dates';
import type { HistoryRow } from './recurrence-detector';

/**
 * O mesmo compromisso pode chegar por mais de um caminho: cadastrado como fixo, visto no extrato, financiamento.
 * Aqui se decide quais sao o mesmo, sempre um para um: duas contas de valor parecido nao podem virar uma so.
 */
export interface Commitment {
  key: string;
  type: 'income' | 'expense';
  cents: number;
  dayOfMonth: number;
  description: string;
}

const SAME_AMOUNT = 0.05;
/** Com o nome em comum, o valor pode variar mais (conta de luz, reajuste). */
const SAME_NAME_AMOUNT = 0.2;
const SAME_DAY = 5;

const LOAN_TEXT = /financ|emprest|consorc|\bcdc\b|\bcredito (imob|pessoal|direto)/;
// Palavras do banco, que nao dizem de quem e a conta.
const BANK_WORDS = new Set([
  'pix', 'ted', 'doc', 'enviado', 'enviada', 'recebido', 'recebida', 'pagamento', 'pagto', 'debito', 'credito', 'automatico', 'boleto',
  'conta', 'para', 'transferencia', 'transf', 'mensal', 'mensalidade', 'parcela', 'banco', 'ltda', 'com', 'des', 'rem', 'compra', 'cartao',
]);

function words(description: string): string[] {
  return normalizeText(description).split(/[^a-z]+/).filter((word) => word.length >= 3 && !BANK_WORDS.has(word));
}

function sharesName(a: string, b: string): boolean {
  const other = new Set(words(b));
  return words(a).some((word) => other.has(word));
}

export function similarAmount(a: number, b: number, tolerance = SAME_AMOUNT): boolean {
  return Math.abs(a - b) <= Math.max(a, b) * tolerance;
}

/** Fixo cadastrado que tambem aparece no extrato. Sem nome em comum, so vale para fixo sem conta (o de quem tem banco conectado). */
export function isRuleOnStatement(rule: Commitment & { accountId: string | null }, seen: Commitment): boolean {
  if (rule.type !== seen.type || dayDistance(rule.dayOfMonth, seen.dayOfMonth) > SAME_DAY) return false;
  if (sharesName(rule.description, seen.description)) return similarAmount(rule.cents, seen.cents, SAME_NAME_AMOUNT);
  return rule.accountId === null && similarAmount(rule.cents, seen.cents);
}

/** Parcela de financiamento que ja esta na lista. O dia do contrato nem sempre e o do debito, entao o texto tambem vale. */
export function isFinancingListed(financing: Commitment, listed: Commitment & { fromStatement: boolean }): boolean {
  if (listed.type !== 'expense' || !similarAmount(financing.cents, listed.cents)) return false;
  return sharesName(financing.description, listed.description)
    || LOAN_TEXT.test(normalizeText(listed.description))
    || (listed.fromStatement && dayDistance(financing.dayOfMonth, listed.dayOfMonth) <= SAME_DAY);
}

/** Pares um para um: cada item da esquerda fica com o melhor que sobrou na direita (nome em comum, depois valor mais perto). */
export function pairCommitments<L extends Commitment, R extends Commitment>(left: L[], right: R[], matches: (a: L, b: R) => boolean): Map<L, R> {
  const free = new Set(right);
  const pairs = new Map<L, R>();
  for (const item of left) {
    const rank = (other: R) => (sharesName(item.description, other.description) ? 0 : 1e12) + Math.abs(item.cents - other.cents);
    const [best] = [...free].filter((other) => matches(item, other)).sort((a, b) => rank(a) - rank(b));
    if (!best) continue;
    pairs.set(item, best);
    free.delete(best);
  }
  return pairs;
}

/** Os pagamentos de um compromisso no extrato, no maximo um por mes: saem do gasto medio. */
export function monthlyPayments(rows: HistoryRow[], commitment: Commitment, { tolerance, sameDay }: { tolerance: number; sameDay: boolean }): string[] {
  const byMonth = new Map<string, HistoryRow>();
  for (const row of rows) {
    if (row.type !== commitment.type || !similarAmount(row.cents, commitment.cents, tolerance)) continue;
    if (sameDay && dayDistance(Number(row.date.slice(8)), commitment.dayOfMonth) > SAME_DAY) continue;
    const month = row.date.slice(0, 7);
    const best = byMonth.get(month);
    if (!best || Math.abs(row.cents - commitment.cents) < Math.abs(best.cents - commitment.cents)) byMonth.set(month, row);
  }
  return [...byMonth.values()].map((row) => row.id);
}
