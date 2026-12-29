import { addMonths, format } from 'date-fns';
import { prisma } from '../../lib/prisma';
import { openBillMonth } from '../accounts/credit-card-overview';
import { projectInstallments } from '../accounts/installment-projection';
import { statementDate } from '../transactions/invoice-month';

const BILLS_LIMIT = 12;
const INSTALLMENT_LOOKBACK_MONTHS = 24;

function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

function addToMonth(months: Map<string, number>, month: string, amount: number): void {
  months.set(month, (months.get(month) ?? 0) + amount);
}

export class OpenFinanceCardsService {
  constructor(private readonly now: () => Date = () => new Date()) {}

  async listBills(userId: string, accountId: string) {
    const account = await prisma.account.findFirst({ where: { id: accountId, userId } });
    if (!account) return { notFound: true as const };

    const bills = await prisma.creditCardBill.findMany({
      where: { userId, accountId },
      orderBy: { dueDate: 'desc' },
      take: BILLS_LIMIT,
    });

    return bills.map((bill) => ({
      id: bill.id,
      dueDate: bill.dueDate,
      totalAmount: Number(bill.totalAmount),
      minimumPayment: bill.minimumPayment === null ? null : Number(bill.minimumPayment),
      financeCharges: bill.financeCharges,
    }));
  }

  /**
   * Quanto ja esta comprometido em parcelas DEPOIS da fatura em aberto de cada cartao (a em
   * aberto ja aparece na estimativa dela). A maioria dos bancos so envia a parcela do mes, e o
   * Open Finance nao traz id de compra: agrupa por descricao, valor e prazo, soma o que ja veio
   * com data futura e projeta o que falta. Nunca devolve mes passado nem o mes corrente.
   */
  async getCommitments(userId: string): Promise<{ total: number; months: Array<{ month: string; amount: number }> }> {
    const now = this.now();
    // totals-filter: nao-se-aplica (parcelas de cartao a vencer: nao e total de receita ou despesa)
    const rows = await prisma.transaction.findMany({
      where: {
        userId,
        source: 'open_finance',
        installmentsTotal: { gt: 1 },
        billingDate: { gte: addMonths(now, -INSTALLMENT_LOOKBACK_MONTHS) },
      },
      select: {
        description: true,
        amount: true,
        installmentNumber: true,
        installmentsTotal: true,
        billingDate: true,
        billingMonth: true,
        billingMonthLockedAt: true,
        accountId: true,
      },
    });

    const currentMonth = format(now, 'yyyy-MM');
    const cutoffs = await this.openBillCutoffs(userId, now, currentMonth);

    const months = new Map<string, number>();
    // Parcela movida a mao conta no mes escolhido; a projecao das que faltam segue o calendario do banco.
    const installments = rows.map((row) => ({ ...row, month: monthKey(statementDate(row)), calendarMonth: monthKey(row.billingDate) }));
    for (const { accountId, month, amount } of projectInstallments(installments)) {
      if (month > (cutoffs.get(accountId ?? '') ?? currentMonth)) addToMonth(months, month, amount);
    }

    const sorted = [...months.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));

    return { total: sorted.reduce((sum, row) => sum + row.amount, 0), months: sorted };
  }

  /** Mes (YYYY-MM) ate o qual cada cartao ja esta coberto pela fatura em aberto; nunca antes do mes corrente. */
  private async openBillCutoffs(userId: string, now: Date, currentMonth: string): Promise<Map<string, string>> {
    const lastClosed = await prisma.creditCardBill.groupBy({
      by: ['accountId'],
      where: { userId },
      _max: { dueDate: true },
    });

    const cutoffs = new Map<string, string>();
    for (const row of lastClosed) {
      const openMonth = openBillMonth(row._max.dueDate, now);
      cutoffs.set(row.accountId, openMonth > currentMonth ? openMonth : currentMonth);
    }
    return cutoffs;
  }
}
