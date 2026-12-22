/**
 * Competencia de fatura: leva o vencimento (billingDate) das compras manuais de cartao de credito
 * para o dia que o ciclo do cartao fecha/vencera (a regra e src/modules/accounts/card-cycle.ts,
 * espelhada em src/lib/card-billing.ts). A data da compra nao muda; so o mes da fatura.
 *
 *   npm run backfill:invoice-competence -- --user <id>                (dry-run, nao grava)
 *   npm run backfill:invoice-competence -- --user <id> --apply        (grava + backfill-invoice-competence-<ts>.json)
 *   npm run backfill:invoice-competence -- --undo <arquivo>           (desfaz o que o --apply gravou)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../src/lib/prisma';
import {
  formatInvoiceCompetenceReport,
  INVOICE_BACKFILL_HELP,
  parseInvoiceCompetenceArgs,
  parseInvoiceCompetenceUndoFile,
  planInvoiceCompetenceBackfill,
  type InvoiceCompetenceChange,
  type InvoiceCompetenceRow,
} from '../src/modules/transactions/invoice-competence-backfill';

const PAGE_SIZE = 1000;
const day = (date: Date): string => date.toISOString().slice(0, 10);
const utcDate = (ymd: string): Date => new Date(`${ymd}T00:00:00.000Z`);

/**
 * So cartao de credito manual com fechamento e vencimento, lancamentos manuais sem bill_id e
 * ainda com billing_date = transaction_date (o que ja foi para outro mes nao e tocado).
 */
async function loadRows(userId: string | undefined): Promise<InvoiceCompetenceRow[]> {
  const accounts = await prisma.account.findMany({
    where: {
      type: 'credit_card',
      source: 'manual',
      closingDay: { not: null },
      dueDay: { not: null },
      ...(userId ? { userId } : {}),
    },
    select: { id: true, closingDay: true, dueDay: true },
  });
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const accountIds = accounts.map((account) => account.id);
  if (accountIds.length === 0) return [];

  const rows: InvoiceCompetenceRow[] = [];
  let cursor: string | undefined;
  for (;;) {
    const batch = await prisma.transaction.findMany({
      where: {
        accountId: { in: accountIds },
        source: 'manual',
        billId: null,
        billingDate: { equals: prisma.transaction.fields.transactionDate },
      },
      select: { id: true, description: true, accountId: true, transactionDate: true, billingDate: true },
      orderBy: { id: 'asc' },
      take: PAGE_SIZE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    for (const row of batch) {
      const account = byId.get(row.accountId as string);
      if (!account || account.closingDay === null || account.dueDay === null) continue;
      rows.push({
        id: row.id,
        description: row.description,
        accountId: row.accountId as string,
        transactionDate: day(row.transactionDate),
        billingDate: day(row.billingDate),
        closingDay: account.closingDay,
        dueDay: account.dueDay,
      });
    }
    if (batch.length < PAGE_SIZE) break;
    cursor = batch[batch.length - 1].id;
  }
  return rows;
}

async function apply(changes: InvoiceCompetenceChange[]): Promise<InvoiceCompetenceChange[]> {
  const applied: InvoiceCompetenceChange[] = [];
  for (const change of changes) {
    // Condiciona ao valor lido no dry-run: se o usuario mexeu na linha no meio do caminho, nao sobrescreve.
    const updated = await prisma.transaction.updateMany({
      where: {
        id: change.id,
        billId: null,
        billingDate: utcDate(change.from.billingDate),
      },
      data: { billingDate: utcDate(change.to.billingDate) },
    });
    if (updated.count === 1) applied.push(change);
  }
  return applied;
}

async function undo(file: string): Promise<void> {
  const { changes } = parseInvoiceCompetenceUndoFile(readFileSync(file, 'utf8'));
  let restored = 0;
  for (const change of changes) {
    const updated = await prisma.transaction.updateMany({
      where: { id: change.id, billingDate: utcDate(change.to.billingDate) },
      data: { billingDate: utcDate(change.from.billingDate) },
    });
    restored += updated.count;
  }
  console.log(`Desfeito: ${restored} de ${changes.length} linhas (as que o usuario mexeu depois ficam como estao).`);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(INVOICE_BACKFILL_HELP);
    return;
  }

  const args = parseInvoiceCompetenceArgs(argv);
  if (args.undoFile) {
    await undo(args.undoFile);
    return;
  }

  const plan = planInvoiceCompetenceBackfill(await loadRows(args.userId));

  if (!args.apply) {
    console.log(formatInvoiceCompetenceReport(plan, { apply: false }));
    return;
  }

  const applied = await apply(plan.changes);
  const file = `backfill-invoice-competence-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({ version: 1, changes: applied }, null, 2));
  console.log(formatInvoiceCompetenceReport(plan, { apply: true }));
  console.log(`Aplicado em ${applied.length} de ${plan.changes.length} linhas`);
  console.log(`Arquivo para desfazer: ${file}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
