import type { Prisma } from '@prisma/client';
import { COUNTED_IN_TOTALS, resolveAccountBalance } from '../../lib/account-balance';
import { asScope, ownedScopeWhere, scopeUserIds, type DataScope } from '../../lib/data-scope';
import { netAmount } from '../../lib/net-amount';
import { prisma } from '../../lib/prisma';
import { occurrenceDate, parseDateOnly, todayInBrazil } from '../../lib/recurrence';
import { isInvestmentCategory } from '../investments/investment-categories';
import { cardInvoices, invoiceMonth, openInvoiceMonth, paymentsOfOtherCards, type BillPayment, type CardCycle, type CardInput } from './card-invoices';
import { isFinancingListed, isRuleOnStatement, monthlyPayments, pairCommitments, similarAmount, type Commitment } from './commitment-matching';
import {
  buildDailyBalances,
  firstNegativeDate,
  type AverageSpending,
  type ForecastItem,
  type ForecastOrigin,
} from './forecast-calculator';
import { addDays, addMonths, dayInMonth, dayKey, daysBetween, effectiveDate, monthsFrom } from './forecast-dates';
import { detectRecurrences, upcomingDates, type HistoryRow } from './recurrence-detector';

/** Meses completos de extrato olhados pelo detector, alem do atual. */
const DETECTION_MONTHS = 6;
const AVERAGE_DAYS = 90;
/** Com menos historico que isto, um gasto medio seria chute: fica so a linha certa. */
const MIN_AVERAGE_DAYS = 30;
/** Cobre a media de 90 dias e as faturas ainda por pagar. */
const CARD_LOOKBACK_MONTHS = 4;
/** Alcanca a primeira parcela das compras mais longas. */
const INSTALLMENT_LOOKBACK_MONTHS = 24;
/** Fatura de cartao de fora varia bem mais que um salario. */
const OTHER_CARD_TOLERANCE = 0.6;
/** Pagamento e vencimento da mesma parcela do financiamento ficam no maximo a esta distancia. */
const SAME_INSTALLMENT_DAYS = 12;

const toCents = (value: unknown): number => Math.round(Number(value) * 100);
const fromCents = (cents: number): number => cents / 100;

export interface CashForecast {
  /** Sem conta de dinheiro visivel nao ha saldo para prever. */
  hasCashAccount: boolean;
  startBalance: number;
  days: Array<{ date: string; certain: number; realistic: number | null }>;
  /** Primeiro dia negativo de cada linha, ou nulo. */
  negativeOn: { certain: string | null; realistic: string | null };
  /** Por data; os ignorados tambem vem, para poder desfazer. */
  items: Array<{
    key: string;
    date: string;
    description: string;
    type: 'income' | 'expense';
    amount: number;
    origin: ForecastOrigin;
    partial: boolean;
    ignored: boolean;
  }>;
  /** Gasto medio por mes (30 dias) usado na linha realista; nulo sem historico suficiente. */
  averageMonthlySpending: { accounts: number; cards: number } | null;
  /** Cartoes fora da previsao por falta do dia de vencimento. */
  cardsWithoutCycle: string[];
}

type RecurringRow = Prisma.RecurringTransactionGetPayload<object>;
type DatedCents = { date: string; cents: number };

const monthStart = (today: string, delta: number): Date => parseDateOnly(`${addMonths(today.slice(0, 7), delta)}-01`);

/** Transferencia futura entre duas contas da lista: as pontas se anulam e so fariam barulho. */
function withoutInternalTransfers<T extends { transferGroupId: string | null }>(rows: T[]): T[] {
  const legs = new Map<string, number>();
  for (const { transferGroupId } of rows) if (transferGroupId) legs.set(transferGroupId, (legs.get(transferGroupId) ?? 0) + 1);
  return rows.filter(({ transferGroupId }) => !transferGroupId || legs.get(transferGroupId) === 1);
}

/** Ocorrencias do lancamento fixo ate `end`. Vencida que o job ainda nao gerou conta hoje. */
function occurrences(rule: RecurringRow, today: string, end: string): Array<{ date: string; index: number }> {
  const dates: Array<{ date: string; index: number }> = [];
  const last = rule.totalInstallments ?? Infinity;
  for (let index = rule.nextOccurrence; index < last; index += 1) {
    const date = dayKey(occurrenceDate(rule.startDate, rule.dayOfMonth, index));
    if (date > end) break;
    dates.push({ date: date < today ? today : date, index });
  }
  return dates;
}

export class CashForecastService {
  constructor(private readonly now: () => Date = () => new Date()) {}

  /** Calculada na hora: nada da previsao e gravado, so o que a pessoa mandou ignorar. */
  async forecast(userIdOrScope: string | DataScope, days: number): Promise<CashForecast> {
    const scope = asScope(userIdOrScope);
    const userIds = scopeUserIds(scope);
    const today = dayKey(todayInBrazil(this.now()));
    const end = addDays(today, days);
    const historyStart = monthStart(today, -DETECTION_MONTHS);
    const tomorrow = parseDateOnly(addDays(today, 1));

    const accounts = await prisma.account.findMany({
      // Conta de investimento nao paga conta: o caixa da corretora fica fora.
      where: { AND: [ownedScopeWhere(scope) as Prisma.AccountWhereInput, { archivedAt: null, type: { not: 'investment' } }] },
      include: { bills: { select: { id: true, dueDate: true, totalAmount: true }, orderBy: { dueDate: 'desc' } } },
      orderBy: { name: 'asc' },
    });
    const cash = accounts.filter((account) => account.type !== 'credit_card');
    const cards = accounts.filter((account) => account.type === 'credit_card');
    const cashIds = cash.map((account) => account.id);
    const cardIds = cards.map((account) => account.id);

    const [nets, historyRows, futureRows, billPaymentRows, cardRows, rules, financings, ignoredRows] = await Promise.all([
      // totals-filter: nao-se-aplica (saldo de hoje: todo movimento ate hoje move o saldo)
      prisma.transaction.groupBy({
        by: ['accountId', 'type'],
        where: { userId: { in: userIds }, status: 'confirmed', accountId: { in: cashIds }, transactionDate: { lt: tomorrow } },
        _sum: { amount: true },
      }),
      prisma.transaction.findMany({
        where: {
          userId: { in: userIds },
          status: 'confirmed',
          accountId: { in: cashIds },
          transactionDate: { gte: historyStart },
          ...COUNTED_IN_TOTALS,
        },
        select: { id: true, accountId: true, type: true, description: true, amount: true, offsetAmount: true, transactionDate: true, recurringTransactionId: true,
          investmentMovementId: true, subCategory: { select: { name: true, isSystem: true } } },
        orderBy: { transactionDate: 'asc' },
      }),
      // totals-filter: nao-se-aplica (lancamento ja feito com data futura: move o saldo no dia dele)
      prisma.transaction.findMany({
        where: {
          userId: { in: userIds },
          status: 'confirmed',
          accountId: { in: cashIds },
          transactionDate: { gte: tomorrow, lte: parseDateOnly(end) },
        },
        select: { id: true, type: true, description: true, amount: true, transactionDate: true, transferGroupId: true },
      }),
      // totals-filter: nao-se-aplica (pagamento de fatura: diz se ja foi paga e revela cartao de fora)
      prisma.transaction.findMany({
        where: {
          userId: { in: userIds },
          accountId: { in: cashIds },
          type: 'expense',
          exclusionReason: 'bill_payment',
          transactionDate: { gte: historyStart },
        },
        select: { id: true, accountId: true, description: true, amount: true, transactionDate: true, pairedTransactionId: true },
      }),
      // totals-filter: nao-se-aplica (fatura do cartao: valor cheio, e os pagamentos precisam aparecer)
      prisma.transaction.findMany({
        where: {
          userId: { in: userIds },
          accountId: { in: cardIds },
          OR: [
            { billingDate: { gte: monthStart(today, -CARD_LOOKBACK_MONTHS) } },
            // Movida a mao para uma fatura mais nova.
            { billingMonth: { gte: monthStart(today, -CARD_LOOKBACK_MONTHS) } },
            { installmentsTotal: { gt: 1 }, billingDate: { gte: monthStart(today, -INSTALLMENT_LOOKBACK_MONTHS) } },
          ],
        },
        select: {
          id: true, accountId: true, type: true, description: true, amount: true, offsetAmount: true, transactionDate: true, billingDate: true,
          billingMonth: true, billingMonthLockedAt: true, billId: true, source: true,
          excludedFromTotals: true, installmentNumber: true, installmentsTotal: true, recurringTransactionId: true,
        },
      }),
      prisma.recurringTransaction.findMany({
        where: {
          active: true,
          OR: [
            { accountId: { in: [...cashIds, ...cardIds] } },
            // Sem conta so aparece para o dono, como as transacoes sem conta.
            ...(scope.includeOwn ? [{ userId: scope.requesterId, accountId: null }] : []),
          ],
        },
      }),
      prisma.financing.findMany({
        where: { AND: [ownedScopeWhere(scope) as Prisma.FinancingWhereInput, { status: 'active' }] },
        select: { id: true, name: true, monthlyPayment: true, startDate: true, installmentsTotal: true, installmentsPaid: true },
      }),
      prisma.forecastIgnoredItem.findMany({ where: { userId: scope.requesterId }, select: { itemKey: true } }),
    ]);

    const ignoredKeys = new Set(ignoredRows.map((row) => row.itemKey));
    const item = (data: Omit<ForecastItem, 'ignored'>): ForecastItem => ({ ...data, ignored: ignoredKeys.has(data.key) });
    const isCard = (accountId: string | null) => accountId !== null && cardIds.includes(accountId);

    const scheduled = withoutInternalTransfers(futureRows).map((row) => item({
      key: `transaction:${row.id}`, date: dayKey(row.transactionDate), description: row.description, type: row.type, cents: toCents(row.amount), origin: 'scheduled',
    }));

    const cashRules = rules.filter((rule) => !isCard(rule.accountId)).map((rule) => ({
      key: `recurring:${rule.id}`, accountId: rule.accountId, type: rule.type, cents: toCents(rule.amount), dayOfMonth: rule.dayOfMonth,
      description: rule.description, dates: occurrences(rule, today, end).map(({ date }) => date),
    }));
    const fixed = cashRules.flatMap(({ key, description, type, cents, dates }) =>
      dates.map((date) => item({ key, date, description, type, cents, origin: 'recurring' })));

    // Inclui o que ja foi lancado com data futura: assim a serie sabe que aquela vez ja esta na lista.
    const history = historyRows.map((row) => ({
      id: row.id,
      accountId: row.accountId as string,
      type: row.type,
      description: row.description,
      cents: toCents(netAmount(row)),
      date: dayKey(row.transactionDate),
      ruleKey: row.recurringTransactionId && `recurring:${row.recurringTransactionId}`,
      isInvestment: row.investmentMovementId !== null || isInvestmentCategory(row.subCategory),
    }));
    // Lancamento ja gerado por uma regra nao serve de indicio: a regra (ativa ou encerrada) e que manda.
    // Aplicacao e resgate contam nos totais, mas sao decisao, nao gasto nem compromisso: a media de um mes de aplicacao alta
    // derrubaria a linha realista. O aporte cadastrado como lancamento fixo continua entrando, pela regra.
    const statement = history.filter((row) => row.ruleKey === null && !row.isInvestment);
    const recurrences = detectRecurrences(statement, today);
    const ruleOf = pairCommitments(cashRules, recurrences, isRuleOnStatement);
    const seenAsRule = new Set(ruleOf.values());
    const detectedOnly = recurrences.filter((recurrence) => !seenAsRule.has(recurrence));

    const cardsWithCycle: Array<{ input: CardInput; name: string }> = [];
    const cardsWithoutCycle: string[] = [];
    const rowsByCard = new Map<string, typeof cardRows>(cardIds.map((id) => [id, []]));
    for (const row of cardRows) rowsByCard.get(row.accountId as string)?.push(row);
    for (const card of cards) {
      const cycle = cardCycle(card);
      if (!cycle) {
        cardsWithoutCycle.push(card.name);
        continue;
      }
      const cardRules = rules.filter((rule) => rule.accountId === card.id);
      cardsWithCycle.push({
        name: card.name,
        input: {
          id: card.id,
          cycle,
          bills: card.bills.map((bill) => ({ id: bill.id, dueDate: bill.dueDate, totalAmount: Number(bill.totalAmount) })),
          rows: (rowsByCard.get(card.id) ?? []).map((row) => ({ ...row, amount: Number(row.amount) })),
          scheduled: cardRules.flatMap((rule) => occurrences(rule, today, end).map(({ date, index }) => ({
            date,
            cents: rule.type === 'expense' ? toCents(rule.amount) : -toCents(rule.amount),
            // Como no job que lanca: parcela conta do mes da primeira, para um mes curto nao pular fatura.
            month: rule.totalInstallments === null ? invoiceMonth(cycle, date) : addMonths(invoiceMonth(cycle, dayKey(rule.startDate)), index),
          }))),
        },
      });
    }
    const billPayments = billPaymentRows.map((row): BillPayment & HistoryRow => ({
      id: row.id, accountId: row.accountId as string, type: 'expense', description: row.description, pairedTransactionId: row.pairedTransactionId,
      date: dayKey(row.transactionDate), cents: toCents(row.amount),
    }));
    // Fatura de cartao que nao esta no app: so se conhece pelo pagamento, que fica fora dos totais e da media.
    const otherCards = detectRecurrences(
      paymentsOfOtherCards(billPayments, cardsWithCycle.map(({ input }) => input)), today, { amountTolerance: OTHER_CARD_TOLERANCE },
    );
    const detected = [...detectedOnly, ...otherCards].flatMap((recurrence) => upcomingDates(recurrence, today, end).map((date) => item({
      key: recurrence.key, date, description: recurrence.description, type: recurrence.type, cents: recurrence.cents, origin: 'detected',
    })));
    const invoices = cardsWithCycle.flatMap(({ input, name }) => cardInvoices(input, billPayments, today, end).map((invoice) => item({
      key: `card:${input.id}:${invoice.month}`,
      date: invoice.date,
      description: invoice.status === 'future' ? `Parcelas no cartão ${name}` : `Fatura ${name}`,
      type: 'expense',
      cents: invoice.cents,
      origin: invoice.status === 'future' ? 'installments' : 'card_bill',
      partial: invoice.status === 'open',
    })));

    const loans = financings
      .map((financing) => ({
        key: `financing:${financing.id}`, type: 'expense' as const, cents: toCents(financing.monthlyPayment), description: financing.name,
        dayOfMonth: financing.startDate.getUTCDate(), start: dayKey(financing.startDate),
        remaining: Math.max(0, financing.installmentsTotal - financing.installmentsPaid),
      }))
      .filter((loan) => loan.cents > 0);
    const listed = [
      ...cashRules.filter((rule) => rule.dates.length > 0).map((rule) => ({ ...rule, fromStatement: false })),
      ...detectedOnly.map((recurrence) => ({ ...recurrence, fromStatement: true })),
    ];
    const loanListedAs = pairCommitments(loans, listed, isFinancingListed);
    const unlistedLoans = loans.filter((loan) => !loanListedAs.has(loan));
    const usedPayments = new Set<string>();
    const isPaid = (loan: Commitment, due: string): boolean => {
      const payment = statement.find((row) => row.type === 'expense' && !usedPayments.has(row.id)
        && similarAmount(row.cents, loan.cents) && Math.abs(daysBetween(row.date, due)) <= SAME_INSTALLMENT_DAYS);
      if (payment) usedPayments.add(payment.id);
      return payment !== undefined;
    };
    const financingItems = unlistedLoans.flatMap((loan) => monthsFrom(addMonths(today.slice(0, 7), -1), end.slice(0, 7))
      .map((month) => dayInMonth(month, loan.dayOfMonth))
      .filter((due) => due >= loan.start && effectiveDate(due, today) !== null && !isPaid(loan, due))
      .map((due) => effectiveDate(due, today) as string)
      .filter((date) => date <= end)
      .slice(0, loan.remaining)
      .map((date) => item({ key: loan.key, date, description: loan.description, type: 'expense', cents: loan.cents, origin: 'financing' })));

    const items = [...scheduled, ...fixed, ...detected, ...invoices, ...financingItems]
      .sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description));

    // O que ja esta na lista nao pode entrar de novo pela media. O que a pessoa ignorou volta para ela: o gasto existiu.
    const listedRowIds = new Set<string>();
    const list = (key: string, rowIds: string[]) => { if (!ignoredKeys.has(key)) rowIds.forEach((id) => listedRowIds.add(id)); };
    const unlistedRows = () => statement.filter((row) => !listedRowIds.has(row.id));
    for (const recurrence of detectedOnly) list(recurrence.key, recurrence.rowIds);
    for (const rule of cashRules) {
      const seen = ruleOf.get(rule);
      if (seen) list(rule.key, seen.rowIds);
      // Fixo sem conta e o de quem tem banco conectado: o pagamento de verdade esta no extrato, com outro nome.
      else if (rule.accountId === null) list(rule.key, monthlyPayments(unlistedRows(), rule, { tolerance: 0.2, sameDay: true }));
    }
    for (const loan of unlistedLoans) list(loan.key, monthlyPayments(unlistedRows(), loan, { tolerance: 0.05, sameDay: false }));

    const average = averageSpending({
      today,
      accounts: cashIds.map((id) => {
        const rows = history.filter((row) => row.accountId === id);
        return {
          firstDate: rows[0]?.date ?? null,
          rows: rows.filter((row) => row.type === 'expense' && !row.isInvestment && (row.ruleKey === null ? !listedRowIds.has(row.id) : ignoredKeys.has(row.ruleKey))),
        };
      }),
      cards: cardsWithCycle.map(({ input }) => {
        const rows = rowsByCard.get(input.id) ?? [];
        const purchases = rows
          // Parcela seguinte e lancamento fixo ja estao nas faturas; a primeira parcela e compra nova.
          .filter((row) => row.type === 'expense' && !row.excludedFromTotals && row.recurringTransactionId === null && (row.installmentNumber ?? 1) === 1)
          .map((row) => ({ date: dayKey(row.transactionDate), cents: toCents(netAmount(row)) }));
        const openMonth = openInvoiceMonth(input, today);
        return {
          firstDate: rows.map((row) => dayKey(row.transactionDate)).sort()[0] ?? null,
          rows: purchases,
          dueDateOf: (day: string) => {
            const month = invoiceMonth(input.cycle, day);
            return dayInMonth(month < openMonth ? openMonth : month, input.cycle.dueDay);
          },
        };
      }),
    });

    const netByAccount = new Map<string, number>();
    for (const { accountId, type, _sum } of nets) {
      if (!accountId) continue;
      const amount = Number(_sum.amount ?? 0);
      netByAccount.set(accountId, (netByAccount.get(accountId) ?? 0) + (type === 'income' ? amount : -amount));
    }
    const startCents = cash.reduce((sum, account) => sum + toCents(resolveAccountBalance(account, netByAccount.get(account.id) ?? 0)), 0);
    const balances = buildDailyBalances({ startCents, items, average, today, days });

    const hasCashAccount = cash.length > 0;
    return {
      hasCashAccount,
      startBalance: fromCents(startCents),
      days: balances.map((day) => ({
        date: day.date,
        certain: fromCents(day.certainCents),
        realistic: day.realisticCents === null ? null : fromCents(day.realisticCents),
      })),
      negativeOn: {
        certain: hasCashAccount ? firstNegativeDate(balances, 'certainCents') : null,
        realistic: hasCashAccount ? firstNegativeDate(balances, 'realisticCents') : null,
      },
      items: items.map(({ cents, partial, ...rest }) => ({ ...rest, amount: fromCents(cents), partial: partial ?? false })),
      averageMonthlySpending: average && {
        accounts: fromCents(Math.round(average.accountCentsPerDay * 30)),
        cards: fromCents(Math.round(average.cards.reduce((sum, card) => sum + card.centsPerDay, 0) * 30)),
      },
      cardsWithoutCycle,
    };
  }

  async ignore(userId: string, itemKey: string): Promise<void> {
    await prisma.forecastIgnoredItem.upsert({
      where: { userId_itemKey: { userId, itemKey } },
      update: {},
      create: { userId, itemKey },
    });
  }

  async restore(userId: string, itemKey: string): Promise<void> {
    await prisma.forecastIgnoredItem.deleteMany({ where: { userId, itemKey } });
  }
}

/** Ciclo do cartao: o cadastrado no manual, as datas do banco no conectado. Sem dia de vencimento, nulo. */
function cardCycle(card: {
  dueDay: number | null;
  closingDay: number | null;
  dueDate: Date | null;
  closeDate: Date | null;
  bills: Array<{ dueDate: Date }>;
}): CardCycle | null {
  const dueDay = card.dueDay ?? (card.bills[0]?.dueDate ?? card.dueDate)?.getUTCDate();
  if (!dueDay) return null;
  return { dueDay, closingDay: card.closingDay ?? card.closeDate?.getUTCDate() ?? null };
}

interface SpendingSource {
  /** Primeiro lancamento conhecido, que diz quanto historico ha. */
  firstDate: string | null;
  rows: DatedCents[];
}

/**
 * Media dos ultimos 90 dias (ou do historico que houver), sem contar hoje. Cada conta e cada cartao tem a sua janela:
 * dividir por 90 os gastos de um banco conectado ha 40 dias daria menos da metade do real.
 */
function averageSpending(input: {
  today: string;
  accounts: SpendingSource[];
  cards: Array<SpendingSource & { dueDateOf: (day: string) => string }>;
}): AverageSpending | null {
  const { today, accounts, cards } = input;
  const windowOf = ({ firstDate }: SpendingSource) => (firstDate === null ? 0 : Math.min(AVERAGE_DAYS, daysBetween(firstDate, today)));
  if (![...accounts, ...cards].some((source) => windowOf(source) >= MIN_AVERAGE_DAYS)) return null;

  const perDay = (source: SpendingSource): number => {
    const window = Math.max(MIN_AVERAGE_DAYS, windowOf(source));
    const start = addDays(today, -window);
    return source.rows.filter((row) => row.date >= start && row.date < today).reduce((sum, row) => sum + row.cents, 0) / window;
  };
  return {
    accountCentsPerDay: accounts.reduce((sum, account) => sum + perDay(account), 0),
    cards: cards.map((card) => ({ centsPerDay: perDay(card), dueDateOf: card.dueDateOf })),
  };
}

export const cashForecastService = new CashForecastService();
