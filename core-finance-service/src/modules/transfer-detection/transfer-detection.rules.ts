import type { AccountType, ExclusionReason } from '@prisma/client';
import { normalizeText, REFUND_TEXT } from '../../lib/refund-text';
import { CARD_PAYMENT_DESCRIPTION } from '../open-finance/open-finance.mappers';

export interface TransferCandidate {
  id: string;
  accountId: string;
  accountType: AccountType;
  /** Usado so para casar o emissor do cartao; nunca logar. */
  accountName: string;
  /** Banco da conta: o cartao "PERSONNALITE MC BLACK" so e reconhecido como Itau por aqui. */
  institutionName?: string | null;
  /** Pendente so entra como credito de cartao; qualquer par com perna pendente exige evidencia de fatura. */
  status: 'confirmed' | 'pending';
  type: 'expense' | 'income';
  amountCents: number;
  date: string; // YYYY-MM-DD
  description: string;
}

/** Linha que ja esta fora dos totais e sem par: so serve de referencia, nunca e alterada. */
export interface ExcludedLeg extends TransferCandidate {
  exclusionReason: ExclusionReason | null;
}

/** `bank_flag`: o banco classificou o outro lado como movimento da mesma pessoa. */
export type PairEvidence = 'bill_payment' | 'transfer_text' | 'holder_name' | 'bank_flag';

export interface PairVerdict {
  expenseId: string;
  incomeId: string;
  reason: 'bill_payment' | 'own_transfer';
  evidence: PairEvidence | null;
}

/** Par em que so um lado ainda conta nos totais: `markId` e a unica linha a marcar. */
export interface AnchoredVerdict extends PairVerdict {
  markId: string;
}

export interface DetectionResult {
  autoPairs: PairVerdict[];
  suggestedPairs: PairVerdict[];
  anchoredPairs: AnchoredVerdict[];
  anchoredSuggestions: AnchoredVerdict[];
  selfPix: Array<{ transactionId: string }>;
  discardedCardPurchases: Array<{ expenseId: string; incomeId: string }>;
  /** Pares com perna pendente sem evidencia de fatura: nao viram nem automatico nem sugestao. */
  pendingDiscarded: Array<{ expenseId: string; incomeId: string }>;
}

export const MAX_DAY_DISTANCE = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

// Textos de pagamento de fatura vistos nos dois lados (banco e cartao).
// A evidencia nasce no texto da SAIDA (banco) e precisa SEMPRE da confirmacao do lado do cartao
// (credito com texto de pagamento recebido): sozinho, nenhum dos lados prova nada.
// "pagto eletron cobranca" (Bradesco) e o texto de QUALQUER boleto: so vale pelo emissor.
// "gastos cartao de credito" e o debito automatico da fatura na conta do Bradesco.
const EXPENSE_BILL_TEXT = /pagamento de fatura|pagamento fatura|gastos cartao de credito/;
// "pagto" cobre o texto do cartao Bradesco ("PAGTO. POR DEB EM C/C").
const CARD_SIDE_PAYMENT = /\b(pagamentos?|pagto)\b/;
const PAYMENT_WORD = /\b(pagto|pagamento|boleto|cobranca)\b/;
const GENERIC_ISSUER_WORDS = new Set([
  'cartao', 'card', 'credito', 'visa', 'mastercard', 'master', 'elo', 'amex', 'infinite', 'black',
  'platinum', 'gold', 'classic', 'standard', 'personnalite', 'uniclass', 'banco', 'bank', 's', 'a', 'sa',
  'credit', 'debit', 'club', 'internacional', 'pass', 'signature', 'titanium',
  // Palavras comuns do portugues e de pagamento: nunca identificam um emissor.
  'de', 'do', 'da', 'dos', 'das', 'e', 'o', 'as', 'os', 'em', 'no', 'na', 'com', 'para', 'por', 'meu', 'minha',
  'conta', 'pagamento', 'pagamentos', 'pagto', 'pago', 'pagar', 'boleto', 'cobranca', 'fatura',
]);
const SHORT_ISSUER_ALLOW_LIST = new Set(['xp', 'nu', 'bb', 'c6']);
const TRANSFER_TEXT = /transferencia (enviada|recebida)/;
const BOLETO_TEXT = /\b(boleto|cobranca)\b/;
const MOVEMENT_TEXT = /\b(pix|ted|transferencia)\b/;
const QR_CODE = /\bqr\b/;
// "Pix enviado para X", "PIX ENVIADO - DES X", "PIX RECEBIDO - REM X", "Pix recebido - X", "TED recebida de X".
const PIX_OR_TED_PERSON = /^(?:pix|ted) (?:enviad|recebid)[oa](?:\s*-\s*(?:des|rem)\b)?(?:\s*-)?(?:\s+(?:para|de|por))?\s+(.+)$/i;
// Nubank: "Transferência Recebida|X|...".
const TRANSFER_PERSON = /^transfer[eê]ncia (?:enviada|recebida)\s*\|\s*([^|]+)/i;
// O texto que alguns bancos poem no lugar do nome ("Pix enviado Pix enviado", "Pix recebido QR Code").
const NOT_A_NAME = /^(pix|ted|qr|chave|via)\b/i;

function normalize(text: string): string[] {
  return normalizeText(text).split(/[^a-z]+/).filter(Boolean);
}

/** Nome da pessoa do outro lado, quando o extrato o traz. */
export function citedPerson(description: string): string | null {
  const text = description.replace(/\s+/g, ' ').trim();
  const match = PIX_OR_TED_PERSON.exec(text) ?? TRANSFER_PERSON.exec(text);
  const words = (match?.[1] ?? '').trim().split(' ').filter(Boolean);
  // O extrato do Bradesco poe a data e o documento depois do nome ("... ALMEIDA 29/10 - DOCTO: 921586"):
  // o nome acaba na primeira palavra com digito ou em "docto". Sem esse corte o nome citado ganha palavras
  // a mais e deixa de ser prefixo do nome completo do titular.
  const end = words.findIndex((word) => /\d/.test(word) || /^docto:?$/i.test(word));
  const name = (end === -1 ? words : words.slice(0, end)).join(' ');
  return name && !NOT_A_NAME.test(name) ? name : null;
}

export function matchesHolderName(citedName: string, holderName: string): boolean {
  const cited = normalize(citedName);
  const holder = normalize(holderName);
  const [short, long] = cited.length <= holder.length ? [cited, holder] : [holder, cited];
  if (short.length < 2) return false;
  return short.every((word, index) => long[index] === word);
}

function dayNumber(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

function citesHolder(description: string, holderNames: string[]): boolean {
  const cited = citedPerson(description);
  return cited !== null && holderNames.some((holder) => matchesHolderName(cited, holder));
}

/** Nome completo (2+ palavras) que nao comeca como o de nenhum titular. Sem titular conhecido, nao da para saber. */
function citesSomeoneElse(description: string, holderNames: string[]): boolean {
  const cited = normalize(citedPerson(description) ?? '');
  if (cited.length < 2 || holderNames.length === 0) return false;
  return !holderNames.some((holder) => {
    const [first, second] = normalize(holder);
    return cited[0] === first && cited[1] === second;
  });
}

/** Pix, TED ou transferencia sem outra pessoa no texto. Compra, saque, salario, boleto e Pix por QR Code nao servem. */
function looksLikeOwnTransfer(description: string, holderNames: string[]): boolean {
  const text = normalizeText(description);
  if (!MOVEMENT_TEXT.test(text) || BOLETO_TEXT.test(text) || QR_CODE.test(text)) return false;
  return citedPerson(description) === null || holderNames.length === 0 || citesHolder(description, holderNames);
}

export function issuerTokens(accountName: string): string[] {
  return normalizeText(accountName)
    .split(/[^a-z0-9]+/)
    .filter((word) => /[a-z]/.test(word))
    .filter((word) => !GENERIC_ISSUER_WORDS.has(word))
    .filter((word) => word.length >= 3 || SHORT_ISSUER_ALLOW_LIST.has(word));
}

function mentionsIssuer(expense: TransferCandidate, income: TransferCandidate): boolean {
  const text = normalizeText(expense.description);
  if (!PAYMENT_WORD.test(text)) return false;
  const words = new Set(text.split(/[^a-z0-9]+/));
  return [...issuerTokens(income.accountName), ...issuerTokens(income.institutionName ?? '')].some((token) => words.has(token));
}

function hasGenuineBillText(expense: TransferCandidate): boolean {
  const text = normalizeText(expense.description);
  return EXPENSE_BILL_TEXT.test(text) || CARD_PAYMENT_DESCRIPTION.test(text);
}

function isRefund(income: TransferCandidate): boolean {
  return REFUND_TEXT.test(normalizeText(income.description));
}

function isBillPayment(expense: TransferCandidate, income: TransferCandidate): boolean {
  if (income.accountType !== 'credit_card' || isRefund(income)) return false;
  // Nos dois caminhos o cartao precisa confirmar um pagamento recebido (corta cashback, ajuste, credito avulso).
  if (!CARD_SIDE_PAYMENT.test(normalizeText(income.description))) return false;
  // Cartao pendente: so o caminho do emissor vale; o texto generico de fatura sozinho nao basta.
  if (income.status === 'pending') return mentionsIssuer(expense, income);
  return hasGenuineBillText(expense) || mentionsIssuer(expense, income);
}

function evidenceFor(
  expense: TransferCandidate,
  income: TransferCandidate,
  holderNames: string[],
): PairEvidence | null {
  if (isBillPayment(expense, income)) return 'bill_payment';
  if (TRANSFER_TEXT.test(normalizeText(expense.description)) || TRANSFER_TEXT.test(normalizeText(income.description))) return 'transfer_text';
  // O nome so de um lado nao prova o par: o outro lado do Pix pode ser um banco que nao esta no app.
  if (
    (citesHolder(expense.description, holderNames) || citesHolder(income.description, holderNames))
    && looksLikeOwnTransfer(expense.description, holderNames) && looksLikeOwnTransfer(income.description, holderNames)
  ) return 'holder_name';
  return null;
}

/** Contas diferentes, ate 2 dias e textos que podem ser o mesmo movimento. Mesmo valor e conferido por quem chama. */
function canBeSameMovement(expense: TransferCandidate, income: TransferCandidate, holderNames: string[]): boolean {
  if (income.accountId === expense.accountId) return false;
  if (!(Math.abs(dayNumber(income.date) - dayNumber(expense.date)) <= MAX_DAY_DISTANCE)) return false;
  if (citesSomeoneElse(expense.description, holderNames) || citesSomeoneElse(income.description, holderNames)) return false;
  // Boleto pago nao chega como Pix, TED ou transferencia: sao dois movimentos de mesmo valor.
  return !(BOLETO_TEXT.test(normalizeText(expense.description)) && MOVEMENT_TEXT.test(normalizeText(income.description)));
}

function groupByAmount<T extends TransferCandidate>(rows: T[]): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const row of rows) groups.set(row.amountCents, [...(groups.get(row.amountCents) ?? []), row]);
  return groups;
}

// Pendente so vale como credito de cartao; qualquer outra pendente (saida, conta corrente) nao e candidata.
const isUsable = (c: TransferCandidate) => c.status !== 'pending' || (c.type === 'income' && c.accountType === 'credit_card');

/**
 * Lado que ainda conta x lado que o banco (ou a pessoa) ja tirou dos totais. So com indicio, e so com ponta excluida
 * livre: a que ja tem o seu par tambem excluido esta resolvida e nao pode puxar uma terceira linha de mesmo valor.
 * A ponta excluida costuma estar sem par porque o outro banco nao esta no app. Por isso a linha a marcar precisa, ela
 * mesma, parecer uma transferencia (ou o par ser um pagamento de fatura confirmado pelo cartao).
 */
function matchExcludedLegs(open: TransferCandidate[], excluded: ExcludedLeg[], holderNames: string[]) {
  const sides = <A extends TransferCandidate, B extends TransferCandidate>(a: A, b: B) =>
    a.type === 'expense' ? { expense: a as TransferCandidate, income: b as TransferCandidate } : { expense: b as TransferCandidate, income: a as TransferCandidate };
  const canPair = (a: TransferCandidate, b: TransferCandidate) => {
    const { expense, income } = sides(a, b);
    return a.type !== b.type && expense.accountType !== 'credit_card' && canBeSameMovement(expense, income, holderNames);
  };

  const excludedByAmount = groupByAmount(excluded.filter(isUsable));
  const free = new Map([...excludedByAmount].map(([amount, legs]) => [amount, legs.filter((leg) => !legs.some((other) => canPair(leg, other)))]));

  const pairs: AnchoredVerdict[] = [];
  const degree = new Map<string, number>();
  for (const row of open) {
    for (const leg of free.get(row.amountCents) ?? []) {
      if (!canPair(row, leg)) continue;
      const { expense, income } = sides(row, leg);
      const evidence = evidenceFor(expense, income, holderNames) ?? (leg.exclusionReason === 'own_transfer' ? 'bank_flag' : null);
      if (evidence === null) continue;
      if (evidence !== 'bill_payment') {
        if (income.accountType === 'credit_card' || leg.exclusionReason === 'bill_payment') continue;
        if (!looksLikeOwnTransfer(row.description, holderNames)) continue;
      }
      pairs.push({
        expenseId: expense.id, incomeId: income.id, reason: evidence === 'bill_payment' ? 'bill_payment' : 'own_transfer', evidence, markId: row.id,
      });
      for (const id of [row.id, leg.id]) degree.set(id, (degree.get(id) ?? 0) + 1);
    }
  }

  const isUnique = (pair: AnchoredVerdict) => degree.get(pair.expenseId) === 1 && degree.get(pair.incomeId) === 1;
  return { anchoredPairs: pairs.filter(isUnique), anchoredSuggestions: pairs.filter((pair) => !isUnique(pair)) };
}

export function detectTransfers(allCandidates: TransferCandidate[], holderNames: string[], excludedLegs: ExcludedLeg[] = []): DetectionResult {
  const candidates = allCandidates.filter(isUsable);
  const result: DetectionResult = {
    autoPairs: [], suggestedPairs: [], anchoredPairs: [], anchoredSuggestions: [], selfPix: [], discardedCardPurchases: [], pendingDiscarded: [],
  };
  const expenses = candidates.filter((c) => c.type === 'expense');
  const incomesByAmount = groupByAmount(candidates.filter((c) => c.type === 'income'));

  const pairs: Array<{ expense: TransferCandidate; income: TransferCandidate }> = [];
  const degree = new Map<string, number>();
  const bump = (id: string) => degree.set(id, (degree.get(id) ?? 0) + 1);

  for (const expense of expenses) {
    for (const income of incomesByAmount.get(expense.amountCents) ?? []) {
      if (!canBeSameMovement(expense, income, holderNames)) continue;
      bump(expense.id);
      bump(income.id);
      if (expense.accountType === 'credit_card') {
        // Compra no cartao nunca e transferencia: so registra o descarte.
        result.discardedCardPurchases.push({ expenseId: expense.id, incomeId: income.id });
      } else {
        pairs.push({ expense, income });
      }
    }
  }

  for (const { expense, income } of pairs) {
    const evidence = evidenceFor(expense, income, holderNames);
    const verdict: PairVerdict = {
      expenseId: expense.id,
      incomeId: income.id,
      reason:
        evidence === 'bill_payment' || (evidence === null && income.accountType === 'credit_card' && (hasGenuineBillText(expense) || mentionsIssuer(expense, income)))
          ? 'bill_payment'
          : 'own_transfer',
      evidence,
    };
    const oneToOne = degree.get(expense.id) === 1 && degree.get(income.id) === 1;
    if ((expense.status === 'pending' || income.status === 'pending') && evidence !== 'bill_payment') {
      result.pendingDiscarded.push({ expenseId: expense.id, incomeId: income.id });
      continue;
    }
    (oneToOne && evidence !== null ? result.autoPairs : result.suggestedPairs).push(verdict);
  }

  // Par comum com indicio vem antes: so a linha que ficou sem ele procura uma ponta ja excluida.
  const taken = new Set([...result.autoPairs, ...result.suggestedPairs.filter((p) => p.evidence !== null)].flatMap((p) => [p.expenseId, p.incomeId]));
  Object.assign(result, matchExcludedLegs(candidates.filter((c) => !taken.has(c.id)), excludedLegs, holderNames));
  const anchored = new Set([...result.anchoredPairs, ...result.anchoredSuggestions].map((p) => p.markId));
  result.suggestedPairs = result.suggestedPairs.filter((p) => !anchored.has(p.expenseId) && !anchored.has(p.incomeId));

  const autoExpenses = new Set(result.autoPairs.map((p) => p.expenseId));
  for (const expense of expenses) {
    if (!autoExpenses.has(expense.id) && !anchored.has(expense.id) && citesHolder(expense.description, holderNames)) {
      result.selfPix.push({ transactionId: expense.id });
    }
  }

  return result;
}
