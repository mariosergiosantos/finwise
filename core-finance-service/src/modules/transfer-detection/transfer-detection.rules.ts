import type { AccountType } from '@prisma/client';
import { CARD_PAYMENT_DESCRIPTION } from '../open-finance/open-finance.mappers';

export interface TransferCandidate {
  id: string;
  accountId: string;
  accountType: AccountType;
  /** Usado so para casar o emissor do cartao; nunca logar. */
  accountName: string;
  /** Pendente so entra como credito de cartao; qualquer par com perna pendente exige evidencia de fatura. */
  status: 'confirmed' | 'pending';
  type: 'expense' | 'income';
  amountCents: number;
  date: string; // YYYY-MM-DD
  description: string;
}

export type PairEvidence = 'bill_payment' | 'transfer_text' | 'holder_name';

export interface PairVerdict {
  expenseId: string;
  incomeId: string;
  reason: 'bill_payment' | 'own_transfer';
  evidence: PairEvidence | null;
}

export interface DetectionResult {
  autoPairs: PairVerdict[];
  suggestedPairs: PairVerdict[];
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
const EXPENSE_BILL_TEXT = /pagamento de fatura|pagamento fatura/;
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
// Sobre o texto normalizado: pega estorno/estornado, reembolso/reembolsado, devolucao/devolvido.
const REFUND_TEXT = /estorn|reembols|devol/;
const TRANSFER_TEXT = /transferencia (enviada|recebida)/;
const PIX_SENT_DES = /^pix enviado\s*-\s*des\s+(.+)$/i;
const PIX_SENT_TO = /^pix enviado para\s+(.+)$/i;

// Minusculas, sem acento, espacos colapsados: base de toda regra de texto.
function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalize(text: string): string[] {
  return normalizeText(text).split(/[^a-z]+/).filter(Boolean);
}

export function extractSentPixName(description: string): string | null {
  const text = description.replace(/\s+/g, ' ').trim();
  const match = PIX_SENT_DES.exec(text) ?? PIX_SENT_TO.exec(text);
  const words = (match?.[1] ?? '').trim().split(' ').filter(Boolean);
  // O extrato do Bradesco poe a data e o documento depois do nome ("... ALMEIDA 29/10 - DOCTO: 921586"):
  // o nome acaba na primeira palavra com digito ou em "docto". Sem esse corte o nome citado ganha palavras
  // a mais e deixa de ser prefixo do nome completo do titular.
  const end = words.findIndex((word) => /\d/.test(word) || /^docto:?$/i.test(word));
  const name = (end === -1 ? words : words.slice(0, end)).join(' ');
  return name ? name : null;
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

function isSelfPix(description: string, holderNames: string[]): boolean {
  const cited = extractSentPixName(description);
  return cited !== null && holderNames.some((holder) => matchesHolderName(cited, holder));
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
  return issuerTokens(income.accountName).some((token) => words.has(token));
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
  if (isSelfPix(expense.description, holderNames) || isSelfPix(income.description, holderNames)) return 'holder_name';
  return null;
}

export function detectTransfers(allCandidates: TransferCandidate[], holderNames: string[]): DetectionResult {
  // Pendente so vale como credito de cartao; qualquer outra pendente (saida, conta corrente) nao e candidata.
  const candidates = allCandidates.filter(
    (c) => c.status !== 'pending' || (c.type === 'income' && c.accountType === 'credit_card'),
  );
  const result: DetectionResult = { autoPairs: [], suggestedPairs: [], selfPix: [], discardedCardPurchases: [], pendingDiscarded: [] };
  const expenses = candidates.filter((c) => c.type === 'expense');
  const incomesByAmount = new Map<number, TransferCandidate[]>();
  for (const income of candidates.filter((c) => c.type === 'income')) {
    const list = incomesByAmount.get(income.amountCents) ?? [];
    list.push(income);
    incomesByAmount.set(income.amountCents, list);
  }

  const pairs: Array<{ expense: TransferCandidate; income: TransferCandidate }> = [];
  const degree = new Map<string, number>();
  const bump = (id: string) => degree.set(id, (degree.get(id) ?? 0) + 1);

  for (const expense of expenses) {
    for (const income of incomesByAmount.get(expense.amountCents) ?? []) {
      if (income.accountId === expense.accountId) continue;
      if (!(Math.abs(dayNumber(income.date) - dayNumber(expense.date)) <= MAX_DAY_DISTANCE)) continue;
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

  const autoExpenses = new Set(result.autoPairs.map((p) => p.expenseId));
  for (const expense of expenses) {
    if (!autoExpenses.has(expense.id) && isSelfPix(expense.description, holderNames)) {
      result.selfPix.push({ transactionId: expense.id });
    }
  }

  return result;
}
