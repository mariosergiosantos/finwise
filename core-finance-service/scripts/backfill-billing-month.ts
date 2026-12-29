/**
 * Mes da fatura do historico dos cartoes com ciclo (a regra e a do app, em src/modules/accounts/billing-backfill.ts).
 *
 *   npm run backfill:billing-month -- --user <id>                (simulacao, nao grava)
 *   npm run backfill:billing-month -- --user <id> --apply        (grava + backfill-billing-month-<ts>.json)
 *   npm run backfill:billing-month -- --undo <arquivo>           (desfaz o que o --apply gravou)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../src/lib/prisma';
import {
  applyBillingBackfill,
  BILLING_BACKFILL_HELP,
  formatBillingBackfillReport,
  parseBillingBackfillArgs,
  parseBillingUndoFile,
  planBillingBackfill,
  undoBillingBackfill,
} from '../src/modules/accounts/billing-backfill';

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(BILLING_BACKFILL_HELP);
    return;
  }

  const args = parseBillingBackfillArgs(argv);
  if (args.undoFile) {
    const { changes } = parseBillingUndoFile(readFileSync(args.undoFile, 'utf8'));
    const restored = await undoBillingBackfill(changes);
    console.log(`Desfeito: ${restored.length} de ${changes.length} linhas (as que o usuario mexeu depois ficam como estao).`);
    return;
  }

  const plan = await planBillingBackfill(args.userId);
  if (!args.apply) {
    console.log(formatBillingBackfillReport(plan, { apply: false }));
    return;
  }

  const applied = await applyBillingBackfill(plan);
  const file = `backfill-billing-month-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({ version: 1, changes: applied }, null, 2));
  console.log(formatBillingBackfillReport(applied, { apply: true }));
  console.log(`Arquivo para desfazer: ${file}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
