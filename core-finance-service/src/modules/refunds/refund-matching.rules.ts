import { merchantKey } from '../../lib/merchant-key';
import { normalizeText, REFUND_TEXT } from '../../lib/refund-text';
import { isCardBillPayment } from '../accounts/credit-card-overview';

/**
 * Quando um lancamento desfaz outro. So certeza vira vinculo automatico: mesma conta, sentido oposto,
 * mesmo valor, original no mesmo dia ou antes e um unico par possivel. O resto fica para a pessoa.
 */
export interface RefundCandidate {
  id: string;
  accountId: string;
  isCard: boolean;
  type: 'expense' | 'income';
  amountCents: number;
  date: string; // YYYY-MM-DD
  description: string;
  /** `false`: so concorre (Pix para conta propria); com ele na disputa, o par deixa de ser unico. */
  linkable: boolean;
}

export interface RefundMatch {
  refundId: string;
  originalId: string;
}

export const CARD_REFUND_MAX_DAYS = 120;
export const PIX_REFUND_MAX_DAYS = 90;
const INSTALLMENT_SWAP_MAX_DAYS = 30;
const RETURNED_BOLETO_MAX_DAYS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

const PIX_TEXT = /\bpix\b/;
// "dev pix" e "pix dev": alguns bancos abreviam. So nesses lugares: "pix enviado dev solucoes" e um pagamento.
const PIX_REFUND_ABBREVIATION = /^dev\b|\bpix dev\b/;
// Inter: ao parcelar uma compra ja feita, o cartao credita o valor cheio e passa a cobrar as parcelas.
const INSTALLMENT_SWAP = /^compra parcelada inter\b/;
// Itau: boleto nao compensado volta para a conta como uma entrada do proprio banco.
const RETURNED_BOLETO = /^entrada itau unibanco\b/;
const BOLETO_PAYMENT = /^pagamento de boleto\b/;
const REFUND_WORDS = /^(est|dev|cred)\b|\b(estorn\w*|reembols\w*|devol\w*|cancelament\w*|cancelad\w*|compras?|creditos?|parcial|total|de|da|do|em|no|na)\b/g;
// Intermediadores que aparecem com "*" na compra e as vezes sem ele no estorno.
const GATEWAY_PREFIX = /^(mp|ec|pag)\s+/;
// Palavras do banco em volta do nome da pessoa num Pix.
const PIX_NOISE = new Set([
  'pix', 'dev', 'enviado', 'enviada', 'recebido', 'recebida', 'transferencia', 'transf', 'des', 'rem', 'de', 'da', 'do', 'para', 'por',
  'qr', 'qrs', 'qrd', 'code', 'qrcode', 'dinamico', 'estatico', 'pagamento', 'pagto', 'envio', 'cred', 'deb', 'docto', 'credito', 'debito', 'pelo', 'pela', 'via', 'total', 'parcial', 'em', 'conta',
]);

/** Chave da loja sem as palavras de estorno. `merchantKey` e espelhada no ai-service, por isso nao muda la. */
export function refundMerchantKey(description: string): string {
  // Separadores soltos sobram depois de tirar as palavras e esconderiam o prefixo "pag*" da merchantKey.
  return merchantKey(normalizeText(description).replace(REFUND_WORDS, ' ').replace(/^[\s\-:().]+/, '').replace(GATEWAY_PREFIX, ''));
}

function isPixRefund(text: string): boolean {
  return PIX_TEXT.test(text) && (REFUND_TEXT.test(text) || PIX_REFUND_ABBREVIATION.test(text));
}

function pixName(text: string): string[] {
  return text
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !/\d/.test(word) && !PIX_NOISE.has(word) && !REFUND_TEXT.test(word));
}

/** Nome cortado pelo banco: um e o comeco do outro, e so a ultima palavra pode estar pela metade. */
export function namesCompatible(a: string[], b: string[]): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.every((word, index) => {
    if (word === long[index]) return true;
    return index === short.length - 1 && (long[index].startsWith(word) || word.startsWith(long[index]));
  });
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function isCertainPair(refund: RefundCandidate, original: RefundCandidate): boolean {
  if (refund.type === original.type) return false;
  const days = daysBetween(original.date, refund.date);
  if (!(days >= 0)) return false;
  const refundText = normalizeText(refund.description);
  const originalText = normalizeText(original.description);

  if (refund.isCard) {
    if (refund.type === 'income' && INSTALLMENT_SWAP.test(refundText)) return days <= INSTALLMENT_SWAP_MAX_DAYS;
    if (refund.type !== 'income' || days > CARD_REFUND_MAX_DAYS) return false;
    // "Estorno Loja Pagamentos" nao e pagamento de fatura; a loja igual, conferida abaixo, garante o par.
    if (!REFUND_TEXT.test(refundText)
      && isCardBillPayment({ ...refund, amount: 0, accountId: refund.accountId, excludedFromTotals: false, billingDate: new Date(0) })) return false;
    const shop = refundMerchantKey(refund.description);
    return shop !== '' && shop === refundMerchantKey(original.description);
  }

  if (refund.type === 'income' && RETURNED_BOLETO.test(refundText)) {
    return days <= RETURNED_BOLETO_MAX_DAYS && BOLETO_PAYMENT.test(originalText);
  }
  if (days > PIX_REFUND_MAX_DAYS || !isPixRefund(refundText)) return false;
  if (!PIX_TEXT.test(originalText) || isPixRefund(originalText)) return false;
  return namesCompatible(pixName(refundText), pixName(originalText));
}

export function matchRefunds(candidates: RefundCandidate[]): RefundMatch[] {
  const groups = new Map<string, RefundCandidate[]>();
  for (const candidate of candidates) {
    const key = `${candidate.accountId}|${candidate.amountCents}`;
    const group = groups.get(key) ?? [];
    group.push(candidate);
    groups.set(key, group);
  }

  const pairs: RefundMatch[] = [];
  const degree = new Map<string, number>();
  const bump = (id: string) => degree.set(id, (degree.get(id) ?? 0) + 1);
  for (const group of groups.values()) {
    for (const refund of group) {
      for (const original of group) {
        if (refund === original || !isCertainPair(refund, original)) continue;
        pairs.push({ refundId: refund.id, originalId: original.id });
        bump(refund.id);
        bump(original.id);
      }
    }
  }

  const linkable = new Set(candidates.filter((candidate) => candidate.linkable).map((candidate) => candidate.id));
  return pairs.filter(({ refundId, originalId }) =>
    degree.get(refundId) === 1 && degree.get(originalId) === 1 && linkable.has(refundId) && linkable.has(originalId));
}
