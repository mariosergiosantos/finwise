import type { AccountType, ExclusionReason, Prisma } from '@prisma/client';
import { COUNTED_IN_TOTALS } from '../../lib/account-balance';
import { prisma } from '../../lib/prisma';
import {
  detectTransfers,
  type PairEvidence,
  type PairVerdict,
  type TransferCandidate,
} from './transfer-detection.rules';

export interface ReportItem {
  id: string;
  date: string;
  amount: number;
  description: string;
  accountName: string;
}

export interface ReportPair {
  expense: ReportItem;
  income: ReportItem;
  reason: PairVerdict['reason'];
  evidence: PairEvidence | null;
}

export interface DetectionReport {
  applied: boolean;
  autoPairs: ReportPair[];
  suggestedPairs: ReportPair[];
  selfPix: ReportItem[];
  discardedCardPurchases: ReportPair[];
  changedTransactionIds: string[];
}

export interface SuggestionDto {
  id: string;
  kind: 'pair' | 'self_pix';
  status: 'pending' | 'accepted' | 'dismissed';
  reason: ExclusionReason;
  expense: ReportItem;
  income: ReportItem | null;
  createdAt: Date;
}

export interface DetectOptions {
  sinceDays?: number;
  apply?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const UNFLAGGED = { excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null } as const;

function toYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function pairKey(expenseId: string, incomeId: string | null): string {
  return `${expenseId}|${incomeId ?? ''}`;
}

export class TransferDetectionService {
  private readonly now: () => Date;

  constructor(deps: { now?: () => Date } = {}) {
    this.now = deps.now ?? (() => new Date());
  }

  async detectForUser(userId: string, opts: DetectOptions = {}): Promise<DetectionReport> {
    const apply = opts.apply ?? false;

    const accounts = await prisma.account.findMany({
      where: { userId },
      select: { id: true, name: true, type: true, holderName: true },
    });
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const holderNames = accounts.map((a) => a.holderName).filter((name): name is string => !!name);

    const where: Prisma.TransactionWhereInput = {
      userId,
      accountId: { in: accounts.map((a) => a.id) },
      transferGroupId: null,
      ...COUNTED_IN_TOTALS,
    };
    if (opts.sinceDays !== undefined) {
      const since = toYmd(new Date(this.now().getTime() - opts.sinceDays * DAY_MS));
      where.transactionDate = { gte: new Date(`${since}T00:00:00Z`) };
    }

    const rows = await prisma.transaction.findMany({
      where,
      select: { id: true, accountId: true, type: true, amount: true, transactionDate: true, description: true },
    });

    const items = new Map<string, ReportItem>();
    const candidates: TransferCandidate[] = [];
    for (const row of rows) {
      const account = row.accountId ? accountById.get(row.accountId) : undefined;
      if (!account || (row.type !== 'expense' && row.type !== 'income')) continue;
      const cents = Math.round(Number(row.amount) * 100);
      const date = toYmd(row.transactionDate);
      candidates.push({
        id: row.id,
        accountId: account.id,
        accountType: account.type as AccountType,
        type: row.type,
        amountCents: cents,
        date,
        description: row.description,
      });
      items.set(row.id, { id: row.id, date, amount: cents / 100, description: row.description, accountName: account.name });
    }

    const dismissedRows = await prisma.transferSuggestion.findMany({
      where: { userId, status: 'dismissed' },
      select: { expenseId: true, incomeId: true },
    });
    const dismissed = new Set(dismissedRows.map((s) => pairKey(s.expenseId, s.incomeId)));

    const result = detectTransfers(candidates, holderNames);
    const item = (id: string) => items.get(id) as ReportItem;
    const toPair = (verdict: PairVerdict): ReportPair => ({
      expense: item(verdict.expenseId),
      income: item(verdict.incomeId),
      reason: verdict.reason,
      evidence: verdict.evidence,
    });
    const notDismissed = (verdict: PairVerdict) => !dismissed.has(pairKey(verdict.expenseId, verdict.incomeId));

    const autoPairs = result.autoPairs.filter(notDismissed);
    const suggestedPairs = result.suggestedPairs.filter(notDismissed);
    // Saida que ja tem sugestao de par (mesmo recusada) nao ganha uma segunda sugestao self_pix.
    const expensesWithPair = new Set(result.suggestedPairs.map((p) => p.expenseId));
    const selfPix = result.selfPix.filter(
      (s) => !expensesWithPair.has(s.transactionId) && !dismissed.has(pairKey(s.transactionId, null)),
    );

    const report: DetectionReport = {
      applied: apply,
      autoPairs: autoPairs.map(toPair),
      suggestedPairs: suggestedPairs.map(toPair),
      selfPix: selfPix.map((s) => item(s.transactionId)),
      discardedCardPurchases: result.discardedCardPurchases.map((d) =>
        toPair({ expenseId: d.expenseId, incomeId: d.incomeId, reason: 'own_transfer', evidence: null }),
      ),
      changedTransactionIds: [],
    };

    if (!apply) return report;

    const changed = new Set<string>();
    await prisma.$transaction(async (tx) => {
      for (const pair of autoPairs) {
        await this.markPair(tx, userId, pair.expenseId, pair.incomeId, pair.reason);
        changed.add(pair.expenseId);
        changed.add(pair.incomeId);
      }
      for (const pair of suggestedPairs) {
        await tx.transferSuggestion.upsert({
          where: { expenseId_incomeId: { expenseId: pair.expenseId, incomeId: pair.incomeId } },
          create: { userId, kind: 'pair', expenseId: pair.expenseId, incomeId: pair.incomeId, reason: pair.reason },
          update: {},
        });
      }
      for (const { transactionId } of selfPix) {
        const existing = await tx.transferSuggestion.findFirst({
          where: { userId, expenseId: transactionId, incomeId: null },
        });
        if (!existing) {
          await tx.transferSuggestion.create({
            data: { userId, kind: 'self_pix', expenseId: transactionId, incomeId: null, reason: 'own_transfer' },
          });
        }
      }
    });
    report.changedTransactionIds = [...changed];
    return report;
  }

  async resolveSuggestion(
    userId: string,
    suggestionId: string,
    action: 'accept' | 'dismiss',
  ): Promise<{ ok: true } | { notFound: true }> {
    const suggestion = await prisma.transferSuggestion.findFirst({ where: { id: suggestionId, userId } });
    if (!suggestion) return { notFound: true };
    const resolvedAt = this.now();

    await prisma.$transaction(async (tx) => {
      if (action === 'dismiss') {
        await tx.transferSuggestion.update({
          where: { id: suggestion.id },
          data: { status: 'dismissed', resolvedAt },
        });
        return;
      }

      if (suggestion.incomeId) {
        await this.markPair(tx, userId, suggestion.expenseId, suggestion.incomeId, suggestion.reason);
      } else {
        await tx.transaction.updateMany({
          where: { id: suggestion.expenseId, userId, transferGroupId: null },
          data: { excludedFromTotals: true, exclusionReason: suggestion.reason, pairedTransactionId: null },
        });
      }
      await tx.transferSuggestion.update({
        where: { id: suggestion.id },
        data: { status: 'accepted', resolvedAt },
      });
      const sameLeg: Prisma.TransferSuggestionWhereInput[] = [{ expenseId: suggestion.expenseId }];
      if (suggestion.incomeId) sameLeg.push({ incomeId: suggestion.incomeId });
      await tx.transferSuggestion.updateMany({
        where: { userId, status: 'pending', id: { not: suggestion.id }, OR: sameLeg },
        data: { status: 'dismissed', resolvedAt },
      });
    });
    return { ok: true };
  }

  async unflagPair(userId: string, transactionId: string): Promise<void> {
    const select = { id: true, type: true, pairedTransactionId: true, exclusionReason: true } as const;
    const current = await prisma.transaction.findFirst({ where: { id: transactionId, userId }, select });
    if (!current) return;
    const partner = current.pairedTransactionId
      ? await prisma.transaction.findFirst({ where: { id: current.pairedTransactionId, userId }, select })
      : null;
    const resolvedAt = this.now();

    await prisma.$transaction(async (tx) => {
      const ids = partner ? [current.id, partner.id] : [current.id];
      for (const id of ids) {
        await tx.transaction.updateMany({
          where: { id, userId, transferGroupId: null },
          data: { ...UNFLAGGED },
        });
      }

      const reason = current.exclusionReason ?? 'manual';
      if (partner) {
        const [expense, income] = current.type === 'expense' ? [current, partner] : [partner, current];
        await tx.transferSuggestion.upsert({
          where: { expenseId_incomeId: { expenseId: expense.id, incomeId: income.id } },
          create: {
            userId,
            kind: 'pair',
            status: 'dismissed',
            expenseId: expense.id,
            incomeId: income.id,
            reason,
            resolvedAt,
          },
          update: { status: 'dismissed', resolvedAt },
        });
        return;
      }

      const existing = await tx.transferSuggestion.findFirst({
        where: { userId, expenseId: current.id, incomeId: null },
      });
      if (existing) {
        await tx.transferSuggestion.update({
          where: { id: existing.id },
          data: { status: 'dismissed', resolvedAt },
        });
      } else if (current.type === 'expense') {
        await tx.transferSuggestion.create({
          data: { userId, kind: 'self_pix', status: 'dismissed', expenseId: current.id, incomeId: null, reason, resolvedAt },
        });
      }
    });
  }

  async undo(userId: string, transactionIds: string[]): Promise<void> {
    if (transactionIds.length === 0) return;
    await prisma.$transaction(async (tx) => {
      await tx.transaction.updateMany({
        where: { userId, id: { in: transactionIds }, transferGroupId: null },
        data: { ...UNFLAGGED },
      });
    });
  }

  private async markPair(
    tx: Prisma.TransactionClient,
    userId: string,
    expenseId: string,
    incomeId: string,
    reason: ExclusionReason,
  ): Promise<void> {
    // Nunca usa transferGroupId: o par detectado continua editavel e removivel como transacoes comuns.
    await tx.transaction.updateMany({
      where: { id: expenseId, userId, transferGroupId: null },
      data: { excludedFromTotals: true, exclusionReason: reason, pairedTransactionId: incomeId },
    });
    await tx.transaction.updateMany({
      where: { id: incomeId, userId, transferGroupId: null },
      data: { excludedFromTotals: true, exclusionReason: reason, pairedTransactionId: expenseId },
    });
  }
}

export const transferDetectionService = new TransferDetectionService();
