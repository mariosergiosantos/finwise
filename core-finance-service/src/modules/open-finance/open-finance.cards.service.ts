import { addMonths, format } from 'date-fns';
import { prisma } from '../../lib/prisma';

const BILLS_LIMIT = 12;
const INSTALLMENT_LOOKBACK_MONTHS = 24;

type InstallmentRow = {
  description: string;
  amount: unknown;
  installmentNumber: number | null;
  installmentsTotal: number | null;
  billingDate: Date;
  accountId: string | null;
};

function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

/** O banco costuma embutir "03/10" na descricao; sem id de compra, isso separaria as parcelas. */
function purchaseKey(row: InstallmentRow): string {
  const description = row.description.replace(/\s*\d{1,2}\/\d{1,2}\s*$/, '').trim().toLowerCase();
  return [row.accountId, description, row.installmentsTotal, Number(row.amount).toFixed(2)].join('|');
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
   * Quanto ja esta comprometido em parcelas nos proximos meses. A maioria dos bancos so
   * envia a parcela do mes, e o Open Finance nao traz id de compra: agrupa por descricao,
   * valor e prazo, soma o que ja veio com data futura e projeta o que falta.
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
        accountId: true,
      },
    });

    const purchases = new Map<string, InstallmentRow[]>();
    for (const row of rows) {
      const key = purchaseKey(row);
      purchases.set(key, [...(purchases.get(key) ?? []), row]);
    }

    const months = new Map<string, number>();
    for (const installments of purchases.values()) {
      this.collectFutureInstallments(installments, months, format(now, 'yyyy-MM'));
    }

    const sorted = [...months.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));

    return { total: sorted.reduce((sum, row) => sum + row.amount, 0), months: sorted };
  }

  private collectFutureInstallments(installments: InstallmentRow[], months: Map<string, number>, currentMonth: string): void {
    const latest = installments.reduce((a, b) => ((b.installmentNumber ?? 0) > (a.installmentNumber ?? 0) ? b : a));
    const amount = Number(latest.amount);

    for (const row of installments) {
      const month = monthKey(row.billingDate);
      if (month > currentMonth) addToMonth(months, month, amount);
    }

    const remaining = (latest.installmentsTotal ?? 0) - (latest.installmentNumber ?? 0);
    for (let offset = 1; offset <= remaining; offset += 1) {
      const projected = new Date(
        Date.UTC(latest.billingDate.getUTCFullYear(), latest.billingDate.getUTCMonth() + offset, 1),
      );
      addToMonth(months, monthKey(projected), amount);
    }
  }
}
