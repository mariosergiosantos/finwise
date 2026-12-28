import type { Prisma } from '@prisma/client';
import { resolveAccountBalance } from '../../lib/account-balance';
import { asScope, ownedScopeWhere, scopeUserIds, type DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { todayInBrazil } from '../../lib/recurrence';
import {
  buildNetWorthHistory,
  monthEnd,
  monthKey,
  monthsEndingAt,
  monthStart,
  type AccountPosition,
  type AssetPosition,
  type LaterMovement,
  type MonthSnapshot,
  type NetWorthMonth,
} from './net-worth-history';

const CAPTURE_BATCH = 200;

type SnapshotOwner = { accountId: string } | { investmentId: string } | { financingId: string };
type Capture = { userId: string; amount: number; owner: SnapshotOwner };

function uniqueWhere(owner: SnapshotOwner, month: Date): Prisma.NetWorthSnapshotWhereUniqueInput {
  if ('accountId' in owner) return { accountId_month: { accountId: owner.accountId, month } };
  if ('investmentId' in owner) return { investmentId_month: { investmentId: owner.investmentId, month } };
  return { financingId_month: { financingId: owner.financingId, month } };
}

export class NetWorthService {
  constructor(private readonly now: () => Date = () => new Date()) {}

  /** Um ponto por mes, do mais antigo ao atual. Comeca no primeiro mes com algum dado. */
  async history(userIdOrScope: string | DataScope, months: number): Promise<{ months: NetWorthMonth[] }> {
    const scope = asScope(userIdOrScope);
    const owned = ownedScopeWhere(scope);
    const window = monthsEndingAt(todayInBrazil(this.now()), months);

    const [accountRows, investmentRows, financingRows] = await Promise.all([
      prisma.account.findMany({
        where: owned as Prisma.AccountWhereInput,
        select: { id: true, type: true, initialBalance: true, providerBalance: true, archivedAt: true },
      }),
      prisma.investment.findMany({
        where: owned as Prisma.InvestmentWhereInput,
        select: { id: true, status: true, amount: true, currentValue: true, startDate: true, updatedAt: true },
      }),
      prisma.financing.findMany({
        where: owned as Prisma.FinancingWhereInput,
        select: { id: true, status: true, outstandingAmount: true, startDate: true, updatedAt: true },
      }),
    ]);

    const accountIds = accountRows.map((account) => account.id);
    const accountTransactions = { userId: { in: scopeUserIds(scope) }, status: 'confirmed' as const, accountId: { in: accountIds } };

    const investmentIds = investmentRows.map((row) => row.id);
    const [nets, laterRows, oldest, snapshotRows, movementRows] = await Promise.all([
      // totals-filter: nao-se-aplica (saldo da conta: todo movimento move o saldo)
      prisma.transaction.groupBy({ by: ['accountId', 'type'], where: accountTransactions, _sum: { amount: true } }),
      // totals-filter: nao-se-aplica (saldo da conta: todo movimento move o saldo)
      prisma.transaction.findMany({
        where: { ...accountTransactions, transactionDate: { gt: monthEnd(window[0]) } },
        select: { accountId: true, type: true, amount: true, transactionDate: true, exclusionReason: true },
      }),
      prisma.transaction.aggregate({ where: accountTransactions, _min: { transactionDate: true } }),
      // Pelo item, e nao pelo dono da linha: o filtro de compartilhamento ja foi aplicado aos itens.
      prisma.netWorthSnapshot.findMany({
        where: {
          month: { gte: monthStart(window[0]) },
          OR: [
            { accountId: { in: accountIds } },
            { investmentId: { in: investmentIds } },
            { financingId: { in: financingRows.map((row) => row.id) } },
          ],
        },
        select: { month: true, amount: true, capturedAt: true, accountId: true, investmentId: true, financingId: true },
      }),
      prisma.investmentMovement.findMany({
        where: { investmentId: { in: investmentIds }, createdAt: { gte: monthStart(window[0]) } },
        select: { investmentId: true, valueDelta: true, occurredAt: true, createdAt: true },
      }),
    ]);

    const netByAccount = new Map<string, number>();
    for (const { accountId, type, _sum } of nets) {
      if (!accountId) continue;
      const amount = Number(_sum.amount ?? 0);
      netByAccount.set(accountId, (netByAccount.get(accountId) ?? 0) + (type === 'income' ? amount : -amount));
    }

    const accounts: AccountPosition[] = accountRows.map((account) => ({
      id: account.id,
      isCard: account.type === 'credit_card',
      connected: account.providerBalance !== null,
      balance: resolveAccountBalance(account, netByAccount.get(account.id) ?? 0),
      archivedAt: account.archivedAt && todayInBrazil(account.archivedAt),
    }));
    const investments: AssetPosition[] = investmentRows.map((row) => ({
      id: row.id,
      active: row.status === 'active',
      value: Number(row.currentValue ?? row.amount),
      startDate: row.startDate,
      updatedAt: row.updatedAt,
    }));
    const financings: AssetPosition[] = financingRows.map((row) => ({
      id: row.id,
      active: row.status === 'active',
      value: Number(row.outstandingAmount),
      startDate: row.startDate,
      updatedAt: row.updatedAt,
    }));
    const laterMovements: LaterMovement[] = laterRows.flatMap((row) =>
      row.accountId
        ? [{
            accountId: row.accountId,
            type: row.type,
            amount: Number(row.amount),
            date: row.transactionDate,
            isBalanceAdjustment: row.exclusionReason === 'balance_adjustment',
          }]
        : []);
    // Aporte ou resgate lancado com data de um mes ja gravado: a conta e recalculada, entao a posicao acompanha.
    const lateMovements = (investmentId: string | null, month: Date, capturedAt: Date) =>
      movementRows
        .filter((row) => row.investmentId === investmentId && row.createdAt > capturedAt && row.occurredAt <= monthEnd(monthKey(month)))
        .reduce((sum, row) => sum + Number(row.valueDelta), 0);
    const snapshots: MonthSnapshot[] = snapshotRows.map((row) => ({
      itemId: (row.accountId ?? row.investmentId ?? row.financingId) as string,
      month: monthKey(row.month),
      amount: Number(row.amount) + (row.investmentId ? lateMovements(row.investmentId, row.month, row.capturedAt) : 0),
    }));

    const starts = snapshots.map((snapshot) => snapshot.month);
    if (oldest._min.transactionDate) starts.push(monthKey(oldest._min.transactionDate));
    const currentMonth = window[window.length - 1];
    const firstWithData = starts.reduce((first, month) => (month < first ? month : first), currentMonth);

    return {
      months: buildNetWorthHistory({
        months: window.filter((month) => month >= firstWithData),
        accounts,
        investments,
        financings,
        laterMovements,
        snapshots,
      }),
    };
  }

  /**
   * Rodada do job: regrava o valor de cada item no mes corrente (dia de Brasilia); a ultima gravacao do
   * mes fica valendo. Conta manual nao entra: o historico dela sai das transacoes e segue as correcoes.
   */
  async captureCurrentMonth(): Promise<{ captured: number }> {
    const month = monthStart(monthKey(todayInBrazil(this.now())));

    const [accounts, investments, financings] = await Promise.all([
      prisma.account.findMany({
        where: { archivedAt: null, providerBalance: { not: null } },
        select: { id: true, userId: true, type: true, initialBalance: true, providerBalance: true },
      }),
      prisma.investment.findMany({ where: { status: 'active' }, select: { id: true, userId: true, amount: true, currentValue: true } }),
      prisma.financing.findMany({ where: { status: 'active' }, select: { id: true, userId: true, outstandingAmount: true } }),
    ]);

    const captures: Capture[] = [
      ...accounts.map((row) => ({ userId: row.userId, amount: resolveAccountBalance(row, 0), owner: { accountId: row.id } })),
      ...investments.map((row) => ({ userId: row.userId, amount: Number(row.currentValue ?? row.amount), owner: { investmentId: row.id } })),
      ...financings.map((row) => ({ userId: row.userId, amount: Number(row.outstandingAmount), owner: { financingId: row.id } })),
    ];

    const capturedAt = this.now();
    let failure: unknown;
    for (let start = 0; start < captures.length; start += CAPTURE_BATCH) {
      const batch = prisma.$transaction(captures.slice(start, start + CAPTURE_BATCH).map(({ userId, amount, owner }) =>
        prisma.netWorthSnapshot.upsert({
          where: uniqueWhere(owner, month),
          update: { amount, capturedAt },
          create: { userId, month, amount, capturedAt, ...owner },
        })));
      // Item excluido no meio da rodada derruba so o lote dele; o erro sobe no fim, para o log do worker.
      await batch.catch((error: unknown) => {
        failure ??= error;
      });
    }

    // Item que saiu durante o mes (resgatado, quitado, arquivado, banco desconectado): o valor gravado
    // antes disso nao e o do fim do mes.
    await prisma.netWorthSnapshot.deleteMany({
      where: {
        month,
        OR: [
          { account: { OR: [{ archivedAt: { not: null } }, { providerBalance: null }] } },
          { investment: { status: { not: 'active' } } },
          { financing: { status: { not: 'active' } } },
        ],
      },
    });

    if (failure) throw failure;
    return { captured: captures.length };
  }
}

export const netWorthService = new NetWorthService();
