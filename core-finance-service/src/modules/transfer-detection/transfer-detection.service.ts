import type { AccountType, ExclusionReason, Prisma } from '@prisma/client';
import { COUNTED_IN_TOTALS } from '../../lib/account-balance';
import { prisma } from '../../lib/prisma';
import {
  detectTransfers,
  MAX_DAY_DISTANCE,
  type AnchoredVerdict,
  type ExcludedLeg,
  type PairEvidence,
  type PairVerdict,
  type TransferCandidate,
} from './transfer-detection.rules';

export interface ReportItem {
  id: string;
  date: string;
  /** Valor em reais (não em centavos). */
  amount: number;
  description: string;
  accountName: string;
}

export interface ReportPair {
  expense: ReportItem;
  income: ReportItem;
  reason: PairVerdict['reason'];
  evidence: PairEvidence | null;
  /** So esta linha muda: a outra ja estava fora dos totais. */
  markId?: string;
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
  reason: ExclusionReason;
  expense: ReportItem;
  income: ReportItem | null;
}

export interface DetectOptions {
  sinceDays?: number;
  apply?: boolean;
  /**
   * So pares (e self_pix) com ao menos uma ponta nestes ids, ex.: as linhas recem-gravadas de uma importacao. A
   * janela pode ser larga sem remarcar pares antigos sem relacao com o lote (inclusive os desfeitos pelo `--undo`
   * do backfill). Ausente: todas as candidatas da janela.
   */
  transactionIds?: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const UNFLAGGED = { excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null } as const;
const DETECTION_REASONS: ExclusionReason[] = ['own_transfer', 'bill_payment'];
// Perna elegivel para ser marcada: ainda conta nos totais, sem par, sem estorno vinculado, fora de transferencia e sem a palavra do usuario.
const ELIGIBLE_LEG = {
  ...COUNTED_IN_TOTALS,
  pairedTransactionId: null,
  transferGroupId: null,
  offsetAmount: 0,
  detectionLockedAt: null,
} as const;

// Aceite explicito do usuario: o lock so barra a deteccao automatica, nao a decisao dele.
const { detectionLockedAt: _lock, ...ACCEPTABLE_LEG } = ELIGIBLE_LEG;
void _lock;

/**
 * Linha que o banco ou a pessoa ja tirou dos totais e que ficou sem par. Serve de referencia para o outro lado, que
 * ainda conta; nunca e alterada (nem recebe o `pairedTransactionId`), entao desfazer nao a devolve aos totais.
 */
const EXCLUDED_LEG = {
  excludedFromTotals: true,
  pairedTransactionId: null,
  transferGroupId: null,
  goalContributionId: null,
  investmentMovementId: null,
  offsetAmount: 0,
  OR: [{ exclusionReason: null }, { exclusionReason: { in: ['own_transfer', 'bill_payment', 'manual'] as ExclusionReason[] } }],
};

class LegConflictError extends Error {
  constructor() {
    super('Transaction legs are no longer eligible');
  }
}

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
      select: { id: true, name: true, type: true, holderName: true, institution: { select: { name: true } } },
    });
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const holderNames = accounts.map((a) => a.holderName).filter((name): name is string => !!name);

    const where: Prisma.TransactionWhereInput = {
      userId,
      accountId: { in: accounts.map((a) => a.id) },
      status: { in: ['confirmed', 'pending'] },
      OR: [ELIGIBLE_LEG, EXCLUDED_LEG],
    };
    // Janela: so aplica/sugere par com ao menos uma perna desde `since`. As candidatas sao lidas com a janela
    // alargada em 2x a distancia maxima, para o grau (ambiguidade) das DUAS pernas ser calculado sobre a
    // vizinhanca inteira: a perna de dentro tem vizinhas ate since-2, e essas, ate since-4.
    let since: string | null = null;
    if (opts.sinceDays !== undefined) {
      const sinceMs = this.now().getTime() - opts.sinceDays * DAY_MS;
      since = toYmd(new Date(sinceMs));
      const widened = toYmd(new Date(sinceMs - 2 * MAX_DAY_DISTANCE * DAY_MS));
      where.transactionDate = { gte: new Date(`${widened}T00:00:00Z`) };
    }
    // totals-filter: nao-se-aplica (candidatas a par, nao soma: as que contam e as excluidas sem par)
    const rows = await prisma.transaction.findMany({
      where,
      select: {
        id: true,
        accountId: true,
        type: true,
        status: true,
        amount: true,
        transactionDate: true,
        description: true,
        excludedFromTotals: true,
        exclusionReason: true,
      },
    });
    const usedLegs = await this.findUsedLegs(userId, rows.filter((row) => row.excludedFromTotals).map((row) => row.id));

    const items = new Map<string, ReportItem>();
    const onlyIds = opts.transactionIds ? new Set(opts.transactionIds) : null;
    const inWindow = (id: string) =>
      (since === null || (items.get(id)?.date ?? '') >= since) && (onlyIds === null || onlyIds.has(id));
    const candidates: TransferCandidate[] = [];
    const excludedLegs: ExcludedLeg[] = [];
    for (const row of rows) {
      if (usedLegs.has(row.id)) continue;
      const account = row.accountId ? accountById.get(row.accountId) : undefined;
      if (!account || (row.type !== 'expense' && row.type !== 'income')) continue;
      if (row.status !== 'confirmed') {
        // Pendente so vale como credito no cartao (pagamento de fatura que o banco ainda nao confirmou).
        if (row.status !== 'pending' || row.type !== 'income' || account.type !== 'credit_card') continue;
      }
      const cents = Math.round(Number(row.amount) * 100);
      const date = toYmd(row.transactionDate);
      const candidate: TransferCandidate = {
        id: row.id,
        accountId: account.id,
        accountType: account.type as AccountType,
        accountName: account.name,
        institutionName: account.institution?.name,
        status: row.status,
        type: row.type,
        amountCents: cents,
        date,
        description: row.description,
      };
      if (row.excludedFromTotals) excludedLegs.push({ ...candidate, exclusionReason: row.exclusionReason });
      else candidates.push(candidate);
      items.set(row.id, { id: row.id, date, amount: cents / 100, description: row.description, accountName: account.name });
    }

    const storedSuggestions = await prisma.transferSuggestion.findMany({
      where: { userId, status: { in: ['dismissed', 'pending'] } },
      select: { expenseId: true, incomeId: true, status: true },
    });
    const dismissed = new Set(
      storedSuggestions.filter((s) => s.status === 'dismissed').map((s) => pairKey(s.expenseId, s.incomeId)),
    );
    // Perna de sugestao pendente espera a decisao do usuario: nunca vira automatica por baixo dela.
    const pendingLegs = new Set(
      storedSuggestions
        .filter((s) => s.status === 'pending')
        .flatMap((s) => (s.incomeId ? [s.expenseId, s.incomeId] : [s.expenseId])),
    );

    const result = detectTransfers(candidates, holderNames, excludedLegs);
    const item = (id: string) => items.get(id) as ReportItem;
    const toPair = (verdict: PairVerdict | AnchoredVerdict): ReportPair => ({
      expense: item(verdict.expenseId),
      income: item(verdict.incomeId),
      reason: verdict.reason,
      evidence: verdict.evidence,
      ...('markId' in verdict ? { markId: verdict.markId } : {}),
    });
    const keep = (verdict: { expenseId: string; incomeId: string }) =>
      (inWindow(verdict.expenseId) || inWindow(verdict.incomeId)) &&
      !dismissed.has(pairKey(verdict.expenseId, verdict.incomeId));
    const touchesPending = (verdict: PairVerdict) => pendingLegs.has(verdict.expenseId) || pendingLegs.has(verdict.incomeId);

    const certain: Array<PairVerdict | AnchoredVerdict> = [...result.autoPairs, ...result.anchoredPairs];
    const autoPairs = certain.filter((p) => keep(p) && !touchesPending(p));
    const suggestedPairs = [
      ...[...result.suggestedPairs, ...result.anchoredSuggestions].filter(keep),
      ...certain.filter((p) => keep(p) && touchesPending(p)),
    ];
    // Saida que ja tem sugestao de par (mesmo recusada) nao ganha uma segunda sugestao self_pix.
    const expensesWithPair = new Set([...result.suggestedPairs, ...suggestedPairs].map((p) => p.expenseId));
    const selfPix = result.selfPix.filter(
      (s) =>
        inWindow(s.transactionId) &&
        !expensesWithPair.has(s.transactionId) &&
        !dismissed.has(pairKey(s.transactionId, null)),
    );

    const report: DetectionReport = {
      applied: apply,
      autoPairs: autoPairs.map(toPair),
      suggestedPairs: suggestedPairs.map(toPair),
      selfPix: selfPix.map((s) => item(s.transactionId)),
      discardedCardPurchases: result.discardedCardPurchases.filter((d) => inWindow(d.expenseId) || inWindow(d.incomeId)).map((d) =>
        toPair({ expenseId: d.expenseId, incomeId: d.incomeId, reason: 'own_transfer', evidence: null }),
      ),
      changedTransactionIds: [],
    };

    if (!apply) return report;

    const changed = new Set<string>();
    await prisma.$transaction(async (tx) => {
      for (const pair of autoPairs) {
        if ('markId' in pair) {
          await this.markAgainstExcluded(tx, userId, pair, pair.reason, false);
          changed.add(pair.markId);
          continue;
        }
        await this.markPair(tx, userId, pair.expenseId, pair.incomeId, pair.reason, false);
        changed.add(pair.expenseId);
        changed.add(pair.incomeId);
      }
      if (changed.size > 0) {
        const ids = [...changed];
        await tx.transferSuggestion.updateMany({
          where: { userId, status: 'pending', OR: [{ expenseId: { in: ids } }, { incomeId: { in: ids } }] },
          data: { status: 'accepted', resolvedAt: this.now() },
        });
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

  /** Pontas excluidas que ja sao o par de alguma linha marcada: nao servem para outra. */
  private async findUsedLegs(userId: string, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await prisma.transaction.findMany({
      where: { userId, pairedTransactionId: { in: ids } },
      select: { pairedTransactionId: true },
    });
    return new Set(rows.map((row) => row.pairedTransactionId as string));
  }

  async listPendingSuggestions(userId: string): Promise<SuggestionDto[]> {
    const suggestions = await prisma.transferSuggestion.findMany({
      where: { userId, status: 'pending' },
      orderBy: { createdAt: 'desc' },
    });
    if (suggestions.length === 0) return [];

    const ids = [...new Set(suggestions.flatMap((s) => (s.incomeId ? [s.expenseId, s.incomeId] : [s.expenseId])))];
    // Sem FK nas pontas: a perna pode ter sumido ou ja ter o seu par; nesses casos a sugestao esta velha.
    const rows = await prisma.transaction.findMany({
      where: { userId, id: { in: ids }, OR: [{ excludedFromTotals: false, offsetAmount: 0 }, EXCLUDED_LEG] },
      select: { id: true, accountId: true, amount: true, transactionDate: true, description: true, excludedFromTotals: true },
    });
    const excluded = new Set(rows.filter((row) => row.excludedFromTotals).map((row) => row.id));
    const accounts = await prisma.account.findMany({ where: { userId }, select: { id: true, name: true } });
    const accountName = new Map(accounts.map((a) => [a.id, a.name]));

    const items = new Map<string, ReportItem>();
    for (const row of rows) {
      items.set(row.id, {
        id: row.id,
        date: toYmd(row.transactionDate),
        amount: Math.round(Number(row.amount) * 100) / 100,
        description: row.description,
        accountName: (row.accountId && accountName.get(row.accountId)) || '',
      });
    }

    const result: SuggestionDto[] = [];
    for (const s of suggestions) {
      const expense = items.get(s.expenseId);
      const income = s.incomeId ? items.get(s.incomeId) : null;
      if (!expense || (s.incomeId && !income)) continue;
      // Nada mais a tirar dos totais.
      if (excluded.has(s.expenseId) && (!s.incomeId || excluded.has(s.incomeId))) continue;
      result.push({ id: s.id, kind: s.kind, reason: s.reason, expense, income: income ?? null });
    }
    return result;
  }

  async resolveSuggestion(
    userId: string,
    suggestionId: string,
    action: 'accept' | 'dismiss',
  ): Promise<{ ok: true } | { notFound: true } | { conflict: true }> {
    const resolvedAt = this.now();
    try {
      return await prisma.$transaction(async (tx): Promise<{ ok: true } | { notFound: true }> => {
        const suggestion = await tx.transferSuggestion.findFirst({
          where: { id: suggestionId, userId, status: 'pending' },
        });
        if (!suggestion) return { notFound: true };

        if (action === 'dismiss') {
          // A palavra do usuario vale por transacao: nenhuma ponta citada volta a ser candidata.
          const cited = suggestion.incomeId ? [suggestion.expenseId, suggestion.incomeId] : [suggestion.expenseId];
          // Condicional: uma corrida com aceite nao pode deixar as pontas marcadas com a sugestao recusada.
          const dismissed = await tx.transferSuggestion.updateMany({
            where: { id: suggestion.id, userId, status: 'pending' },
            data: { status: 'dismissed', resolvedAt },
          });
          if (dismissed.count !== 1) return { notFound: true };
          await tx.transaction.updateMany({
            where: { userId, id: { in: cited } },
            data: { detectionLockedAt: resolvedAt },
          });
          return { ok: true };
        }

        if (suggestion.incomeId) {
          const pair = { expenseId: suggestion.expenseId, incomeId: suggestion.incomeId };
          const [leg, ...others] = await tx.transaction.findMany({
            where: { userId, id: { in: [pair.expenseId, pair.incomeId] }, ...EXCLUDED_LEG },
            select: { id: true },
          });
          if (leg && others.length === 0) {
            const markId = leg.id === pair.expenseId ? pair.incomeId : pair.expenseId;
            await this.markAgainstExcluded(tx, userId, { ...pair, markId }, suggestion.reason, true);
          } else {
            await this.markPair(tx, userId, pair.expenseId, pair.incomeId, suggestion.reason, true);
          }
        } else {
          const marked = await tx.transaction.updateMany({
            where: { id: suggestion.expenseId, userId, ...ACCEPTABLE_LEG },
            data: {
              excludedFromTotals: true,
              exclusionReason: suggestion.reason,
              pairedTransactionId: null,
              detectionLockedAt: null,
            },
          });
          if (marked.count !== 1) throw new LegConflictError();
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
        return { ok: true };
      });
    } catch (error) {
      if (error instanceof LegConflictError) return { conflict: true };
      throw error;
    }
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
      // Parceira que nao aponta de volta ja estava fora dos totais por conta propria: fica como esta.
      const ids = partner?.pairedTransactionId === current.id ? [current.id, partner.id] : [current.id];
      // E quem so saiu dos totais por causa desta linha volta com ela.
      await this.releasePartners(userId, ids, tx);
      for (const id of ids) {
        await tx.transaction.updateMany({
          where: { id, userId, transferGroupId: null },
          data: { ...UNFLAGGED, detectionLockedAt: resolvedAt },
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

  /**
   * Remocao que NAO e decisao do usuario (banco apagou a linha, conexao ou arquivo excluido): devolve aos
   * totais a parceira de par detectado de cada id, fora do proprio lote. Sem lock e sem dismissal (diferente
   * do unflagPair). Linha que o usuario marcou depois (manual) ou transferencia (grupo) fica como esta.
   */
  async releasePartners(
    userId: string,
    transactionIds: string[],
    client: Pick<Prisma.TransactionClient, 'transaction'> = prisma,
  ): Promise<void> {
    if (transactionIds.length === 0) return;
    await client.transaction.updateMany({
      where: {
        userId,
        pairedTransactionId: { in: transactionIds },
        id: { notIn: transactionIds },
        transferGroupId: null,
        exclusionReason: { in: DETECTION_REASONS },
      },
      data: { ...UNFLAGGED },
    });
  }

  async undo(userId: string, transactionIds: string[]): Promise<void> {
    if (transactionIds.length === 0) return;
    await prisma.$transaction(async (tx) => {
      // So desfaz marcas de deteccao: linha que o usuario marcou depois (manual) ou transferencia (grupo) fica.
      const found = await tx.transaction.findMany({
        where: { userId, id: { in: transactionIds }, transferGroupId: null, exclusionReason: { in: DETECTION_REASONS } },
        select: { id: true, pairedTransactionId: true },
      });
      if (found.length === 0) return;
      const ids = found.map((row) => row.id);
      await tx.transaction.updateMany({
        where: { userId, id: { in: ids }, transferGroupId: null, exclusionReason: { in: DETECTION_REASONS } },
        data: { ...UNFLAGGED },
      });
      const partnerIds = [
        ...new Set(found.map((row) => row.pairedTransactionId).filter((id): id is string => !!id && !ids.includes(id))),
      ];
      if (partnerIds.length > 0) {
        await tx.transaction.updateMany({
          where: {
            userId,
            id: { in: partnerIds },
            pairedTransactionId: { in: ids },
            transferGroupId: null,
            exclusionReason: { in: DETECTION_REASONS },
          },
          data: { ...UNFLAGGED },
        });
      }
    });
  }

  /** Marca so a linha que ainda conta; a outra e lida de novo porque pode ter voltado aos totais nesse meio tempo. */
  private async markAgainstExcluded(
    tx: Prisma.TransactionClient,
    userId: string,
    pair: { expenseId: string; incomeId: string; markId: string },
    reason: ExclusionReason,
    explicit: boolean,
  ): Promise<void> {
    const partnerId = pair.markId === pair.expenseId ? pair.incomeId : pair.expenseId;
    const partner = await tx.transaction.findFirst({ where: { id: partnerId, userId, ...EXCLUDED_LEG }, select: { id: true } });
    const marked = await tx.transaction.updateMany({
      where: { id: pair.markId, userId, ...(explicit ? ACCEPTABLE_LEG : ELIGIBLE_LEG) },
      data: {
        excludedFromTotals: true, exclusionReason: reason, pairedTransactionId: partnerId, ...(explicit ? { detectionLockedAt: null } : {}),
      },
    });
    if (!partner || marked.count !== 1) throw new LegConflictError();
  }

  private async markPair(
    tx: Prisma.TransactionClient,
    userId: string,
    expenseId: string,
    incomeId: string,
    reason: ExclusionReason,
    explicit: boolean,
  ): Promise<void> {
    // Aceite explicito ignora o lock (e o destrava); a deteccao automatica mantem a guarda completa.
    const guard = explicit ? ACCEPTABLE_LEG : ELIGIBLE_LEG;
    const unlock = explicit ? { detectionLockedAt: null } : {};
    // Nunca usa transferGroupId: o par detectado continua editavel e removivel como transacoes comuns.
    // As duas pontas precisam estar elegiveis; senao desfaz tudo (a transacao do $transaction reverte).
    const expense = await tx.transaction.updateMany({
      where: { id: expenseId, userId, ...guard },
      data: { excludedFromTotals: true, exclusionReason: reason, pairedTransactionId: incomeId, ...unlock },
    });
    const income = await tx.transaction.updateMany({
      where: { id: incomeId, userId, ...guard },
      data: { excludedFromTotals: true, exclusionReason: reason, pairedTransactionId: expenseId, ...unlock },
    });
    if (expense.count !== 1 || income.count !== 1) throw new LegConflictError();
  }
}

export const transferDetectionService = new TransferDetectionService();
