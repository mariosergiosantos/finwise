/**
 * Parcelas de fatura importada: leva a parcela da data da compra original para o mes da fatura e grava
 * numero e total (a regra e a do importador, em src/modules/transactions/installment-import.ts).
 *
 *   npm run backfill:installments -- --user <id>                (simulacao, nao grava)
 *   npm run backfill:installments -- --user <id> --apply        (grava + backfill-installments-<ts>.json)
 *   npm run backfill:installments -- --undo <arquivo>           (desfaz o que o --apply gravou)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../src/lib/prisma';
import {
  BACKFILL_HELP,
  formatInstallmentBackfillReport,
  parseInstallmentBackfillArgs,
  parseInstallmentUndoFile,
  planInstallmentBackfill,
  type InstallmentBackfillRow,
  type InstallmentChange,
} from '../src/modules/transactions/installment-backfill';

const PAGE_SIZE = 1000;
const day = (date: Date): string => date.toISOString().slice(0, 10);
const utcDate = (ymd: string): Date => new Date(`${ymd}T00:00:00.000Z`);

/** So o que veio de importacao de arquivo: o Open Finance ja grava a parcela no mes certo. */
async function loadRows(userId: string | undefined): Promise<InstallmentBackfillRow[]> {
  const rows: InstallmentBackfillRow[] = [];
  let cursor: string | undefined;

  for (;;) {
    const page = await prisma.transaction.findMany({
      where: {
        ...(userId ? { userId } : {}),
        source: 'manual',
        importedFileId: { not: null },
        installmentNumber: null,
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take: PAGE_SIZE,
      select: { id: true, description: true, transactionDate: true, billingDate: true },
    });
    rows.push(
      ...page.map((row) => ({
        id: row.id,
        description: row.description,
        transactionDate: day(row.transactionDate),
        billingDate: day(row.billingDate),
      })),
    );
    if (page.length < PAGE_SIZE) return rows;
    cursor = page[page.length - 1].id;
  }
}

async function apply(changes: InstallmentChange[]): Promise<InstallmentChange[]> {
  const applied: InstallmentChange[] = [];
  for (const change of changes) {
    // Guarda no where: so grava se a linha continua como o plano a viu (ninguem editou a data nem a parcela).
    const result = await prisma.transaction.updateMany({
      where: { id: change.id, transactionDate: utcDate(change.from.transactionDate), installmentNumber: null },
      data: {
        transactionDate: utcDate(change.to.transactionDate),
        ...(change.to.purchaseDate ? { purchaseDate: utcDate(change.to.purchaseDate) } : {}),
        installmentNumber: change.to.installmentNumber,
        installmentsTotal: change.to.installmentsTotal,
      },
    });
    if (result.count > 0) applied.push(change);
  }
  return applied;
}

async function undo(file: string): Promise<void> {
  const { changes } = parseInstallmentUndoFile(readFileSync(file, 'utf8'));
  let restored = 0;
  for (const change of changes) {
    const result = await prisma.transaction.updateMany({
      where: { id: change.id, transactionDate: utcDate(change.to.transactionDate), installmentNumber: change.to.installmentNumber },
      data: {
        transactionDate: utcDate(change.from.transactionDate),
        ...(change.to.purchaseDate ? { purchaseDate: null } : {}),
        installmentNumber: change.from.installmentNumber,
        installmentsTotal: change.from.installmentsTotal,
      },
    });
    restored += result.count;
  }
  console.log(`Desfeito: ${restored} de ${changes.length} linhas (as que o usuario mexeu depois ficam como estao).`);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(BACKFILL_HELP);
    return;
  }

  const args = parseInstallmentBackfillArgs(argv);
  if (args.undoFile) {
    await undo(args.undoFile);
    return;
  }

  const plan = planInstallmentBackfill(await loadRows(args.userId));

  if (!args.apply) {
    console.log(formatInstallmentBackfillReport(plan, { apply: false }));
    return;
  }

  const applied = await apply(plan.changes);
  const file = `backfill-installments-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({ version: 1, changes: applied }, null, 2));
  const movedApplied = applied.filter((change) => change.from.transactionDate !== change.to.transactionDate).length;
  console.log(
    formatInstallmentBackfillReport(
      { changes: applied, moved: movedApplied, numbersOnly: applied.length - movedApplied },
      { apply: true },
    ),
  );
  console.log(`Arquivo para desfazer: ${file}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
