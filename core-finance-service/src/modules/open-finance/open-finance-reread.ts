import type { Prisma, Transaction } from '@prisma/client';
import { z } from 'zod';
import type { ExistingCategory } from '../../lib/ai-service.client';
import type { PluggyClient, PluggyTransaction } from '../../lib/pluggy.client';
import { prisma } from '../../lib/prisma';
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
};

export type AccountReread = Omit<RereadPlan, 'unseen'> & { account: { id: string; name: string }; gone: LocalTransaction[] };

const toCents = (value: unknown): number => Math.round(Number(value) * 100);

export function planReread(
  account: { isCard: boolean },
  rows: LocalTransaction[],
  bank: PluggyTransaction[],
  categories: ExistingCategory[],
): RereadPlan {
  if (bank.length === 0) return { missing: [], changes: [], unseen: [] };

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
  return { missing, changes, unseen };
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
    const { missing, changes, unseen } = planReread({ isCard: type === 'credit_card' }, rows, bank, categories);
    const alive = unseen.length > 0
      ? new Set((await pluggy.listTransactionsByIds(externalId as string, unseen.map((row) => row.externalId as string))).map((row) => row.id))
      : new Set<string>();
    result.push({ account: { id, name }, missing, changes, gone: unseen.filter((row) => !alive.has(row.externalId as string)) });
  }
  return result;
}

/**
 * Grava o plano. `save` recebe o conteudo do arquivo de desfazer antes da primeira escrita e de novo no fim, com os
 * ids das linhas criadas.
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
  const content = (createdIds: string[]) => JSON.stringify({ userId, createdIds, changed, removed }, null, 2);
  save(content([]));

  for (const { row, data } of changes) await prisma.transaction.updateMany({ where: { id: row.id, userId }, data });

  const createdIds: string[] = [];
  for (const { account, missing } of plans) {
    if (missing.length === 0) continue;
    const bills = await prisma.creditCardBill.findMany({ where: { accountId: account.id }, select: { id: true, externalId: true } });
    const billIds = new Map(bills.map((bill) => [bill.externalId, bill.id]));
    createdIds.push(...(await sync.upsertTransactions({ id: account.id, userId }, missing, { firstSync: false, billIds })));
  }
  if (removed.length > 0) await sync.removeTransactions(userId, removed.map((row) => row.externalId as string));
  save(content(createdIds));
}

const undoSchema = z.object({
  userId: z.string().uuid(),
  createdIds: z.array(z.string()),
  changed: z.array(z.object({ id: z.string(), data: z.record(z.string(), z.unknown()) })),
  removed: z.array(z.record(z.string(), z.unknown())),
});

/** Volta ao que era. Vinculos de estorno e pares das linhas removidas nao voltam: a deteccao os refaz. */
export async function undoReread(userId: string, raw: string): Promise<{ created: number; changed: number; removed: number }> {
  const undo = undoSchema.parse(JSON.parse(raw));
  if (undo.userId !== userId) throw new Error('o arquivo é de outro usuário');

  if (undo.createdIds.length > 0) await prisma.transaction.deleteMany({ where: { userId, id: { in: undo.createdIds } } });
  for (const { id, data } of undo.changed) {
    await prisma.transaction.updateMany({ where: { id, userId }, data: data as Prisma.TransactionUpdateManyMutationInput });
  }
  if (undo.removed.length > 0) {
    // O abatido e do trigger: a linha volta sem o vinculo, entao volta inteira.
    const rows = undo.removed.map(({ offsetAmount: _offset, ...row }) => row);
    await prisma.transaction.createMany({ data: rows as unknown as Prisma.TransactionCreateManyInput[] });
  }
  return { created: undo.createdIds.length, changed: undo.changed.length, removed: undo.removed.length };
}
