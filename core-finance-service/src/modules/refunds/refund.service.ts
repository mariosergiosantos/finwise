import { Prisma } from '@prisma/client';
import { COUNTED_IN_TOTALS } from '../../lib/account-balance';
import { prisma } from '../../lib/prisma';
import { CARD_REFUND_MAX_DAYS, matchRefunds, type RefundCandidate } from './refund-matching.rules';

export interface RefundItem {
  id: string;
  date: string;
  amount: number;
  description: string;
  accountName: string;
}

export interface RefundReport {
  applied: boolean;
  pairs: Array<{ refund: RefundItem; original: RefundItem }>;
}

export interface RefundDetectOptions {
  sinceDays?: number;
  apply?: boolean;
  /** So vinculos com ao menos uma ponta nestes ids (as linhas recem-gravadas de uma importacao). */
  transactionIds?: string[];
}

export interface RefundOriginalCandidate extends RefundItem {
  /** O que ainda pode ser abatido. */
  remaining: number;
}

interface NewLink {
  refundId: string;
  originalId: string;
  amountCents: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MANUAL_WINDOW_DAYS = 366;
const EXACT_CANDIDATES = 20;
const RECENT_CANDIDATES = 50;

const toCents = (value: unknown): number => Math.round(Number(value) * 100);
const toYmd = (date: Date): string => date.toISOString().slice(0, 10);

/** Linhas que podem ter vinculo: contam nos totais e nao sao ponta de aporte ou resgate, que o movimento da posicao controla. */
const LINKABLE = { ...COUNTED_IN_TOTALS, investmentMovementId: null };

const ROW_SELECT = {
  id: true,
  type: true,
  amount: true,
  offsetAmount: true,
  transactionDate: true,
  description: true,
  excludedFromTotals: true,
  account: { select: { id: true, name: true, type: true } },
} as const;

type Row = Prisma.TransactionGetPayload<{ select: typeof ROW_SELECT }>;

const toItem = (row: Row): RefundItem => ({
  id: row.id,
  date: toYmd(row.transactionDate),
  amount: Number(row.amount),
  description: row.description,
  accountName: row.account?.name ?? '',
});
const remainingCents = (row: Row): number => toCents(row.amount) - toCents(row.offsetAmount);

class RefundConflictError extends Error {}
/** Vinculo repetido, linha excluida no meio do caminho e deadlock. */
const LOST_RACE_CODES = ['P2002', 'P2003', 'P2034'];

/**
 * Vinculos entre um estorno (ou devolucao de Pix) e o lancamento que ele desfaz. Aqui so se cria e remove vinculo:
 * o `offsetAmount` das duas linhas e mantido por trigger no banco. Transferencias, aportes e ajustes de saldo nao
 * entram porque ja estao fora dos totais (`COUNTED_IN_TOTALS`); aporte e resgate contam, e saem por `LINKABLE`.
 */
export class RefundService {
  private readonly now: () => Date;

  constructor(deps: { now?: () => Date } = {}) {
    this.now = deps.now ?? (() => new Date());
  }

  async detectForUser(userId: string, opts: RefundDetectOptions = {}): Promise<RefundReport> {
    const since = opts.sinceDays === undefined ? null : new Date(this.now().getTime() - opts.sinceDays * DAY_MS);
    const rows = await prisma.transaction.findMany({
      where: {
        userId,
        // O Pix para conta propria nunca e vinculado, mas concorre: a devolucao sem nome pode ser dele.
        OR: [LINKABLE, { exclusionReason: 'own_transfer' }],
        accountId: { not: null },
        offsetAmount: 0,
        refundLockedAt: null,
        // A janela vale para o estorno; o original pode ser bem anterior.
        ...(since ? { transactionDate: { gte: new Date(since.getTime() - CARD_REFUND_MAX_DAYS * DAY_MS) } } : {}),
      },
      select: ROW_SELECT,
    });

    const byId = new Map(rows.map((row) => [row.id, row]));
    const onlyIds = opts.transactionIds ? new Set(opts.transactionIds) : null;
    const candidates = rows.flatMap((row): RefundCandidate[] => {
      if (!row.account || (row.type !== 'expense' && row.type !== 'income')) return [];
      return [{
        id: row.id,
        accountId: row.account.id,
        isCard: row.account.type === 'credit_card',
        type: row.type,
        amountCents: toCents(row.amount),
        date: toYmd(row.transactionDate),
        description: row.description,
        linkable: !row.excludedFromTotals,
      }];
    });

    const pairs: RefundReport['pairs'] = [];
    for (const { refundId, originalId } of matchRefunds(candidates)) {
      const refund = byId.get(refundId) as Row;
      const original = byId.get(originalId) as Row;
      if (since && toYmd(refund.transactionDate) < toYmd(since)) continue;
      if (onlyIds && !onlyIds.has(refundId) && !onlyIds.has(originalId)) continue;
      // Um vinculo por vez: se outra rodada ja gravou este par, os demais seguem.
      if (opts.apply && !(await this.save(userId, [{ refundId, originalId, amountCents: toCents(refund.amount) }]))) continue;
      pairs.push({ refund: toItem(refund), original: toItem(original) });
    }

    return { applied: opts.apply ?? false, pairs };
  }

  /** Lancamentos que `id` pode estar desfazendo: mesmo valor primeiro, depois os mais recentes. */
  async listCandidates(
    userId: string,
    id: string,
    search?: string,
  ): Promise<{ notFound: true } | { remaining: number; candidates: RefundOriginalCandidate[] }> {
    const refund = await prisma.transaction.findFirst({ where: { id, userId, ...LINKABLE }, select: ROW_SELECT });
    if (!refund) return { notFound: true };

    const refundDay = new Date(`${toYmd(refund.transactionDate)}T00:00:00Z`);
    const where: Prisma.TransactionWhereInput = {
      userId,
      ...LINKABLE,
      id: { not: id },
      type: refund.type === 'income' ? 'expense' : 'income',
      transactionDate: { gte: new Date(refundDay.getTime() - MANUAL_WINDOW_DAYS * DAY_MS), lt: new Date(refundDay.getTime() + DAY_MS) },
      ...(search ? { description: { contains: search.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const } } : {}),
    };
    const orderBy = [{ transactionDate: 'desc' as const }, { createdAt: 'desc' as const }];
    // totals-filter: nao-se-aplica (listas de candidatos; o where acima ja traz COUNTED_IN_TOTALS, por LINKABLE)
    const exactQuery = prisma.transaction.findMany({ where: { ...where, amount: refund.amount }, orderBy, take: EXACT_CANDIDATES, select: ROW_SELECT });
    // totals-filter: nao-se-aplica (idem)
    const recentQuery = prisma.transaction.findMany({ where, orderBy, take: RECENT_CANDIDATES, select: ROW_SELECT });
    const [exact, recent] = await Promise.all([exactQuery, recentQuery]);

    const unique = new Map([...exact, ...recent].map((row) => [row.id, row]));
    return {
      remaining: remainingCents(refund) / 100,
      candidates: [...unique.values()]
        .filter((row) => remainingCents(row) > 0)
        .map((row) => ({ ...toItem(row), remaining: remainingCents(row) / 100 })),
    };
  }

  /** Vinculo manual. O valor do estorno abate os originais do mais antigo para o mais novo, ate acabar. */
  async link(userId: string, id: string, originalIds: string[]): Promise<{ ok: true } | { notFound: true } | { conflict: true }> {
    const rows = await prisma.transaction.findMany({
      where: { userId, ...LINKABLE, id: { in: [id, ...originalIds] } },
      select: ROW_SELECT,
    });
    const refund = rows.find((row) => row.id === id);
    const wanted = new Set(originalIds.filter((originalId) => originalId !== id));
    const originals = rows.filter((row) => wanted.has(row.id));
    if (!refund || originals.length === 0 || originals.length !== wanted.size) return { notFound: true };
    if (originals.some((row) => row.type === refund.type || toYmd(row.transactionDate) > toYmd(refund.transactionDate))) {
      return { conflict: true };
    }

    let left = remainingCents(refund);
    const links: NewLink[] = [];
    for (const original of originals.sort((a, b) => a.transactionDate.getTime() - b.transactionDate.getTime())) {
      const amountCents = Math.min(left, remainingCents(original));
      if (amountCents <= 0) continue;
      links.push({ refundId: id, originalId: original.id, amountCents });
      left -= amountCents;
    }

    if (links.length === 0 || !(await this.save(userId, links))) return { conflict: true };
    return { ok: true };
  }

  /** Desfaz os vinculos da linha, por qualquer lado. Os estornos envolvidos nao sao mais vinculados sozinhos. */
  async unlink(userId: string, id: string): Promise<{ ok: true } | { notFound: true }> {
    const where = { userId, OR: [{ refundId: id }, { originalId: id }] };
    return prisma.$transaction(async (tx) => {
      const links = await tx.transactionRefund.findMany({ where, select: { refundId: true } });
      if (links.length === 0) return { notFound: true as const };
      await tx.transactionRefund.deleteMany({ where });
      await tx.transaction.updateMany({
        where: { userId, id: { in: links.map((link) => link.refundId) } },
        data: { refundLockedAt: this.now() },
      });
      return { ok: true as const };
    });
  }

  /** Desfaz os pares de um backfill, sem travar as linhas (nao e decisao sobre cada lancamento). */
  async undo(userId: string, pairs: Array<{ refundId: string; originalId: string }>): Promise<number> {
    if (pairs.length === 0) return 0;
    const { count } = await prisma.transactionRefund.deleteMany({ where: { userId, OR: pairs } });
    return count;
  }

  /** `false`: outra gravacao chegou antes e o vinculo nao cabe mais (nada fica gravado). */
  private async save(userId: string, links: NewLink[]): Promise<boolean> {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.transactionRefund.createMany({
          data: links.map(({ refundId, originalId, amountCents }) => ({ userId, refundId, originalId, amount: amountCents / 100 })),
        });
        // O trigger ja somou e segura as linhas ate o commit: aqui se ve o efeito de quem chegou antes.
        // totals-filter: nao-se-aplica (confere as linhas do vinculo, nao soma)
        const rows = await tx.transaction.findMany({
          where: { id: { in: links.flatMap((link) => [link.refundId, link.originalId]) } },
          select: { id: true, type: true, amount: true, offsetAmount: true, excludedFromTotals: true },
        });
        const typeOf = new Map(rows.map((row) => [row.id, row.type]));
        if (
          rows.some((row) => row.excludedFromTotals || toCents(row.offsetAmount) > toCents(row.amount))
          || links.some((link) => typeOf.get(link.refundId) === typeOf.get(link.originalId))
        ) {
          throw new RefundConflictError();
        }
      });
      return true;
    } catch (error) {
      const lostRace = error instanceof Prisma.PrismaClientKnownRequestError && LOST_RACE_CODES.includes(error.code);
      if (error instanceof RefundConflictError || lostRace) return false;
      throw error;
    }
  }
}

export const refundService = new RefundService();
