import { createHash } from 'node:crypto';
import type { AccountType, ExclusionReason, TransactionStatus, TransactionType } from '@prisma/client';
import type { PluggyAccount, PluggyConnector, PluggyTransaction } from '../../lib/pluggy.client';
import { calendarDateTimeToDate } from '../../lib/calendar-date-time';

const DEFAULT_INSTITUTION_COLOR = '#8B5CF6';
const SAME_PERSON_TRANSFER_PREFIX = '04';
const INVESTMENT_YIELD_OPERATION = 'RENDIMENTO_APLIC_FINANCEIRA';
// Operacoes do banco fora dos totais, com o motivo de cada uma. Investimento nao entra aqui: aplicacao e
// saida, resgate e rendimento sao receita.
const EXCLUDED_OPERATIONS = new Map<string, ExclusionReason>([['PAGAMENTO_FATURA', 'bill_payment']]);
const CARD_PAYMENT_CATEGORY = /credit card payment|pagamento com cart[aã]o de cr[eé]dito/i;
// Pagamento da fatura debitado da conta do banco: chega no cartao como credito "OUTROS" ("PAGAMENTO COM SALDO").
const CARD_PAYMENT_FROM_ACCOUNT = /pagamento via conta/i;
export const CARD_PAYMENT_DESCRIPTION = /^pagamento com saldo/i;

const ACCOUNT_TYPE_BY_SUBTYPE: Record<string, AccountType> = {
  CHECKING_ACCOUNT: 'checking',
  SAVINGS_ACCOUNT: 'savings',
  CREDIT_CARD: 'credit_card',
};

export type MappedTransaction = {
  source: 'open_finance';
  externalId: string;
  externalProviderId: string | null;
  fingerprint: string;
  description: string;
  amount: number;
  type: TransactionType;
  status: TransactionStatus;
  transactionDate: Date;
  billingDate: Date;
  /** Dia da compra original; ausente quando o banco não informa. */
  purchaseDate?: Date;
  installmentNumber: number | null;
  installmentsTotal: number | null;
  excludedFromTotals: boolean;
  exclusionReason: ExclusionReason | null;
};

export type MappedAccount = {
  source: 'open_finance';
  externalId: string;
  name: string;
  type: AccountType;
  providerBalance: number;
  creditLimit: number | null;
  availableCreditLimit: number | null;
  closeDate: Date | null;
  dueDate: Date | null;
  lastFour: string | null;
  holderName: string | null;
};

const HOLDER_NAME_MAX = 120;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Data e hora do lancamento: o instante da Pluggy convertido para o relogio de Brasilia e guardado
 * nos componentes UTC (ver calendar-date-time), para o dia nunca mudar por fuso e a hora exibida ser
 * a local. Data sem horario (texto `YYYY-MM-DD` ou meia-noite UTC) e so o dia, sem deslocar.
 */
export function toCalendarDate(isoDate: string): Date {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return calendarDateTimeToDate(isoDate.slice(0, 10));
  const isDateOnly = parsed.getTime() % DAY_MS === 0;
  return calendarDateTimeToDate(isDateOnly ? isoDate.slice(0, 10) : isoDate);
}

const isForeign = (transaction: PluggyTransaction): boolean => Boolean(transaction.currencyCode) && transaction.currencyCode !== 'BRL';

/** Compra em outra moeda que chegou sem o valor em reais: entra pelo valor original ate o banco corrigir. */
export function isMissingConversion(transaction: PluggyTransaction): boolean {
  return isForeign(transaction) && !transaction.amountInAccountCurrency;
}

/** O valor original, e nao o convertido: mudar a conta aqui faria toda compra antiga em dolar parecer nova. */
export function buildFingerprint(transaction: PluggyTransaction): string {
  const parts = [
    toCalendarDate(transaction.date).toISOString().slice(0, 10),
    Math.abs(transaction.amount).toFixed(2),
    transaction.description.trim().toLowerCase(),
    String(transaction.order ?? 0),
  ];
  return createHash('sha256').update(parts.join('|')).digest('hex');
}

// Aplicacao automatica do saldo parado (Invest Facil do Bradesco): a pessoa nao decidiu investir e o dinheiro
// continua disponivel. So a ida e a volta; o rendimento e receita.
const AUTOMATIC_SWEEP = /^(aplic(a[cç][aã]o|\.)?|resgate)\s*invest\s*f[aá]cil/i;

export function isAutomaticSweep(description: string): boolean {
  return AUTOMATIC_SWEEP.test(description.trim());
}

/**
 * Por que o banco manda o movimento para fora dos totais (null = conta nos totais):
 * pagamento de fatura (operacao, categoria, "pagamento via conta", descricao) -> bill_payment;
 * categoria 04 (mesma pessoa) -> own_transfer; aplicacao automatica do saldo -> investment.
 */
export function exclusionReasonFor(transaction: PluggyTransaction): ExclusionReason | null {
  const { operationType, operationTypeAdditionalInfo, category, categoryId, description } = transaction;

  if (operationType === INVESTMENT_YIELD_OPERATION) return null;
  if (isAutomaticSweep(description)) return 'investment';
  const byOperation = operationType ? EXCLUDED_OPERATIONS.get(operationType) : undefined;
  if (byOperation) return byOperation;
  // Debito no cartao e compra ou parcela, nunca pagamento: "PARC PARCELAMEN INTER" vem com essa categoria.
  const isCardDebit = transaction.type === 'DEBIT' && Boolean(transaction.creditCardMetadata);
  if (category && CARD_PAYMENT_CATEGORY.test(category) && !isCardDebit) return 'bill_payment';
  if (transaction.type === 'CREDIT') {
    if (operationTypeAdditionalInfo && CARD_PAYMENT_FROM_ACCOUNT.test(operationTypeAdditionalInfo)) return 'bill_payment';
    if (CARD_PAYMENT_DESCRIPTION.test(description.trim())) return 'bill_payment';
  }
  if (categoryId?.startsWith(SAME_PERSON_TRANSFER_PREFIX)) return 'own_transfer';
  return null;
}

export function isExcludedFromTotals(transaction: PluggyTransaction): boolean {
  return exclusionReasonFor(transaction) !== null;
}

function resolveBillingDate(transaction: PluggyTransaction, transactionDate: Date): Date {
  const forecast = transaction.creditCardMetadata?.billForecastDate;
  return forecast ? new Date(`${forecast}-01T00:00:00.000Z`) : transactionDate;
}

export function mapTransaction(transaction: PluggyTransaction): MappedTransaction {
  const transactionDate = toCalendarDate(transaction.date);
  const purchase = transaction.creditCardMetadata?.purchaseDate;

  return {
    source: 'open_finance',
    externalId: transaction.id,
    externalProviderId: transaction.providerId ?? null,
    fingerprint: buildFingerprint(transaction),
    description: transaction.description,
    // O sinal varia por tipo de conta e diverge entre documentacao e Sandbox; `type` nao.
    amount: Math.abs((isForeign(transaction) && transaction.amountInAccountCurrency) || transaction.amount),
    type: transaction.type === 'CREDIT' ? 'income' : 'expense',
    status: transaction.status === 'PENDING' ? 'pending' : 'confirmed',
    transactionDate,
    billingDate: resolveBillingDate(transaction, transactionDate),
    // Ausente, e não nulo: a releitura sem o campo não apaga a data já gravada.
    ...(purchase ? { purchaseDate: toCalendarDate(purchase) } : {}),
    installmentNumber: transaction.creditCardMetadata?.installmentNumber ?? null,
    installmentsTotal: transaction.creditCardMetadata?.totalInstallments ?? null,
    excludedFromTotals: isExcludedFromTotals(transaction),
    exclusionReason: exclusionReasonFor(transaction),
  };
}

function lastFourDigits(number?: string | null): string | null {
  const digits = number?.replace(/\D/g, '') ?? '';
  return digits ? digits.slice(-4) : null;
}

function optionalDate(value?: string | null): Date | null {
  return value ? toCalendarDate(value) : null;
}

function holderNameFrom(owner: unknown): string | null {
  if (typeof owner !== 'string') return null;
  const trimmed = owner.trim().slice(0, HOLDER_NAME_MAX).trim();
  return trimmed || null;
}

export function mapAccount(account: PluggyAccount): MappedAccount {
  return {
    source: 'open_finance',
    externalId: account.id,
    name: account.marketingName || account.name,
    type: ACCOUNT_TYPE_BY_SUBTYPE[account.subtype ?? ''] ?? 'other',
    providerBalance: account.balance,
    creditLimit: account.creditData?.creditLimit ?? null,
    availableCreditLimit: account.creditData?.availableCreditLimit ?? null,
    closeDate: optionalDate(account.creditData?.balanceCloseDate),
    dueDate: optionalDate(account.creditData?.balanceDueDate),
    // Numero completo nao e guardado. O titular serve para reconhecer PIX para si mesmo.
    lastFour: lastFourDigits(account.number),
    holderName: holderNameFrom(account.owner),
  };
}

export function institutionStyleFrom(connector: PluggyConnector): { sigla: string; color: string } {
  const letters = connector.name
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase();

  return {
    sigla: letters || '?',
    color: connector.primaryColor ? `#${connector.primaryColor}` : DEFAULT_INSTITUTION_COLOR,
  };
}
