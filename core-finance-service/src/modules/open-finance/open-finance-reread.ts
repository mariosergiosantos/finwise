import type { Prisma, Transaction } from '@prisma/client';
import { z } from 'zod';
import type { ExistingCategory } from '../../lib/ai-service.client';
import type { PluggyClient, PluggyTransaction } from '../../lib/pluggy.client';
import { prisma } from '../../lib/prisma';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { findBankMatch } from './bank-row-match';
import { mapTransaction } from './open-finance.mappers';
import type { OpenFinanceSyncService } from './open-finance.sync.service';
import { INTEREST_PAYMENT_DESCRIPTION, resolvePluggyCategory } from './pluggy-category-map';

/**
 * Releitura do historico inteiro das contas conectadas. A sincronizacao de rotina so ve a ultima semana, entao um
 * erro antigo (linha que nunca chegou, compra em dolar gravada pelo valor original) nunca se corrige sozinho.
 */
export type LocalTransaction = Transaction;

type ChangeData = Partial<Pick<Transaction, 'excludedFromTotals' | 'exclusionReason' | 'categoryId' | 'subCategoryId'>> & { amount?: number };
export type RereadChange = { row: LocalTransaction; data: ChangeData };

export type RereadPlan = {
  /** O banco tem e o app nao. */
  missing: PluggyTransaction[];
  changes: RereadChange[];
  /** O app tem e a leitura nao trouxe: so some se o banco confirmar pelo id. */
  unseen: LocalTransaction[];
  /** Linhas do app que ja tem o seu lancamento no banco: a que falta nao pode tomar nenhuma delas. */
  claimedIds: string[];
};

export type AccountReread = Omit<RereadPlan, 'unseen'> & {
  account: { id: string; name: string };
  gone: LocalTransaction[];
  /** Linhas que a conciliacao de fatura inseriu: a que falta pode adotar uma delas em vez de criar outra. */
  statementRows: LocalTransaction[];
};

const UNDO_TIMEOUT_MS = 60_000;
const toCents = (value: unknown): number => Math.round(Number(value) * 100);

export function planReread(
  account: { isCard: boolean },
  rows: LocalTransaction[],
  bank: PluggyTransaction[],
  categories: ExistingCategory[],
): RereadPlan {
  if (bank.length === 0) return { missing: [], changes: [], unseen: [], claimedIds: [] };

  const mapped = bank.map((source) => ({ source, mapped: mapTransaction(source) }));
  const byExternalId = new Map(rows.map((row) => [row.externalId, row]));
  const matches = new Map<PluggyTransaction, LocalTransaction>();
  const claimed = new Set<string>();
  const claim = (source: PluggyTransaction, row: LocalTransaction | undefined) => {
    if (!row || claimed.has(row.id)) return;
    matches.set(source, row);
    claimed.add(row.id);
  };
  // Primeiro todos os pares certos: linhas parecidas nao podem tomar o lugar de quem tem o id.
  for (const { source } of mapped) claim(source, byExternalId.get(source.id));
  for (const entry of mapped) if (!matches.has(entry.source)) claim(entry.source, findBankMatch(rows, entry.mapped, claimed));

  const missing: PluggyTransaction[] = [];
  const changes: RereadChange[] = [];
  for (const entry of mapped) {
    const row = matches.get(entry.source);
    if (!row) {
      missing.push(entry.source);
      continue;
    }

    const data: ChangeData = {};
    if (toCents(row.amount) !== toCents(entry.mapped.amount)) data.amount = entry.mapped.amount;
    // So a parcela do cartao que o app excluiu como pagamento de fatura; o que a pessoa marcou tem outro motivo.
    if (
      account.isCard && row.type === 'expense' && row.excludedFromTotals && row.exclusionReason === 'bill_payment'
      && !row.pairedTransactionId && !entry.mapped.excludedFromTotals
    ) {
      Object.assign(data, { excludedFromTotals: false, exclusionReason: null });
    }
    if (row.categorySource === 'provider' && !row.categoryLockedAt && INTEREST_PAYMENT_DESCRIPTION.test(entry.source.description.trim())) {
      const category = resolvePluggyCategory(entry.source.categoryId, categories, entry.source);
      if (category && (category.categoryId !== row.categoryId || category.subCategoryId !== row.subCategoryId)) Object.assign(data, category);
    }
    if (Object.keys(data).length > 0) changes.push({ row, data });
  }

  const oldest = mapped.reduce((min, entry) => (entry.mapped.transactionDate < min ? entry.mapped.transactionDate : min), mapped[0].mapped.transactionDate);
  const unseen = rows.filter((row) => row.source === 'open_finance' && row.externalId && !claimed.has(row.id) && row.transactionDate >= oldest);
  return { missing, changes, unseen, claimedIds: [...claimed] };
}

/** So leitura: o que mudaria em cada conta com conexao ativa. */
export async function readHistory(
  userId: string,
  pluggy: Pick<PluggyClient, 'listTransactions' | 'listTransactionsByIds'>,
): Promise<AccountReread[]> {
  const accounts = await prisma.account.findMany({
    where: { userId, externalId: { not: null }, type: { not: 'investment' }, connection: { status: 'active' } },
    select: { id: true, name: true, type: true, externalId: true },
  });
  const categories = (await prisma.category.findMany({ where: { isSystem: true }, select: { id: true, name: true, parentId: true } }))
    .map((category) => ({ id: category.id, name: category.name, parent_id: category.parentId }));

  const result: AccountReread[] = [];
  for (const { id, name, type, externalId } of accounts) {
    const bank = await pluggy.listTransactions(externalId as string, {});
    // totals-filter: nao-se-aplica (compara linha a linha com o banco, nao soma)
    const rows = await prisma.transaction.findMany({ where: { userId, accountId: id } });
    const { missing, changes, unseen, claimedIds } = planReread({ isCard: type === 'credit_card' }, rows, bank, categories);
    const alive = unseen.length > 0
      ? new Set((await pluggy.listTransactionsByIds(externalId as string, unseen.map((row) => row.externalId as string))).map((row) => row.id))
      : new Set<string>();
    result.push({
      account: { id, name },
      missing,
      changes,
      claimedIds,
      gone: unseen.filter((row) => !alive.has(row.externalId as string)),
      statementRows: missing.length > 0 ? rows.filter((row) => row.source === 'statement' && !claimedIds.includes(row.id)) : [],
    });
  }
  return result;
}

/**
 * Grava o plano. `save` recebe o conteudo do arquivo de desfazer antes da primeira escrita. Ele nao depende do que foi
 * gravado de fato (as criadas sao achadas pelo id do banco), entao desfaz tambem uma gravacao que parou no meio.
 */
export async function applyReread(
  userId: string,
  plans: AccountReread[],
  sync: Pick<OpenFinanceSyncService, 'upsertTransactions' | 'removeTransactions'>,
  save: (content: string) => void,
): Promise<void> {
  const changes = plans.flatMap((plan) => plan.changes);
  const removed = plans.flatMap((plan) => plan.gone);
  const changed = changes.map(({ row, data }) => ({
    id: row.id,
    data: Object.fromEntries(Object.keys(data).map((key) => {
      const previous = row[key as keyof LocalTransaction];
      return [key, key === 'amount' ? Number(previous) : previous];
    })),
  }));
  const missingIds = plans.flatMap((plan) => plan.missing.map((row) => row.id));
  const statementRows = plans.flatMap((plan) => plan.statementRows);
  save(JSON.stringify({ userId, missingIds, statementRows, changed, removed }, null, 2));

  for (const { row, data } of changes) await prisma.transaction.updateMany({ where: { id: row.id, userId }, data });

  for (const { account, missing, claimedIds } of plans) {
    if (missing.length === 0) continue;
    const bills = await prisma.creditCardBill.findMany({ where: { accountId: account.id }, select: { id: true, externalId: true } });
    const billIds = new Map(bills.map((bill) => [bill.externalId, bill.id]));
    await sync.upsertTransactions({ id: account.id, userId }, missing, { firstSync: false, billIds, claimedIds });
  }
  if (removed.length > 0) await sync.removeTransactions(userId, removed.map((row) => row.externalId as string));
}

const undoSchema = z.object({
  userId: z.string().uuid(),
  missingIds: z.array(z.string()),
  statementRows: z.array(z.record(z.string(), z.unknown())),
  changed: z.array(z.object({ id: z.string(), data: z.record(z.string(), z.unknown()) })),
  removed: z.array(z.record(z.string(), z.unknown())),
});

/** O abatido e do trigger: a linha volta sem o vinculo de estorno, entao volta inteira. */
function withoutOffset({ offsetAmount: _offset, ...row }: Record<string, unknown>): Record<string, unknown> {
  return row;
}

/**
 * O par nao volta: a parceira foi solta na remocao e hoje conta. A linha que a deteccao tinha excluido volta contando
 * tambem, para o par poder ser refeito; sem isso so um lado ficaria fora dos totais.
 */
function withoutPair(row: Record<string, unknown>): Record<string, unknown> {
  if (!row.pairedTransactionId) return row;
  // O que a pessoa excluiu continua excluido.
  if (row.exclusionReason === 'manual') return { ...row, pairedTransactionId: null };
  return { ...row, pairedTransactionId: null, excludedFromTotals: false, exclusionReason: null };
}

/** Volta ao que era, tudo ou nada. Vinculos de estorno e pares das linhas removidas ficam para a deteccao refazer. */
export async function undoReread(userId: string, raw: string): Promise<{ created: number; changed: number; removed: number }> {
  const undo = undoSchema.parse(JSON.parse(raw));
  if (undo.userId !== userId) throw new Error('o arquivo é de outro usuário');

  return prisma.$transaction(async (tx) => {
    // totals-filter: nao-se-aplica (procura as linhas pelo id do banco, nao soma)
    const written = await tx.transaction.findMany({ where: { userId, externalId: { in: undo.missingIds } }, select: { id: true } });
    const adoptable = new Map(undo.statementRows.map((row) => [row.id, row]));
    const createdIds = written.map(({ id }) => id).filter((id) => !adoptable.has(id));

    // A linha criada pode ja ter par: a parceira nao pode ficar escondida apontando para o que nao existe.
    await transferDetectionService.releasePartners(userId, createdIds, tx);
    await tx.transaction.deleteMany({ where: { userId, id: { in: createdIds } } });
    for (const { id } of written) {
      const previous = adoptable.get(id);
      if (previous) await tx.transaction.updateMany({ where: { id, userId }, data: withoutOffset(previous) as Prisma.TransactionUpdateManyMutationInput });
    }
    for (const { id, data } of undo.changed) {
      await tx.transaction.updateMany({ where: { id, userId }, data: data as Prisma.TransactionUpdateManyMutationInput });
    }
    // skipDuplicates: gravacao que parou antes de remover deixou a linha no lugar.
    const { count } = await tx.transaction.createMany({
      data: undo.removed.map((row) => withoutPair(withoutOffset(row))) as unknown as Prisma.TransactionCreateManyInput[],
      skipDuplicates: true,
    });
    return { created: createdIds.length, changed: undo.changed.length, removed: count };
  }, { timeout: UNDO_TIMEOUT_MS });
}
