/**
 * Reclassifica transações antigas com as categorias padrão novas.
 *
 *   npm run backfill:categories -- --user <id> --owner "Nome Titular"          (dry-run, não grava)
 *   npm run backfill:categories -- --user <id> --owner "Nome Titular" --apply  (grava + backfill-categories-<ts>.json)
 *   npm run backfill:categories -- --undo <arquivo>                            (desfaz o que o --apply gravou)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../src/lib/prisma';
import {
  BACKFILL_HELP,
  formatBackfillReport,
  parseBackfillArgs,
  parseUndoFile,
  planCategoryBackfill,
  type BackfillRow,
  type PlannedChange,
} from '../src/modules/categorization/category-backfill';

const PAGE_SIZE = 1000;

async function loadRows(userId: string | undefined): Promise<BackfillRow[]> {
  const rows: BackfillRow[] = [];
  let cursor: string | undefined;

  for (;;) {
    const page = await prisma.transaction.findMany({
      where: {
        ...(userId ? { userId } : {}),
        categoryLockedAt: null,
        excludedFromTotals: false,
        transferGroupId: null,
        goalContributionId: null,
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take: PAGE_SIZE,
      select: {
        id: true,
        description: true,
        type: true,
        categoryId: true,
        subCategoryId: true,
        categorySource: true,
        categoryConfidence: true,
        categoryLockedAt: true,
        excludedFromTotals: true,
        transferGroupId: true,
        goalContributionId: true,
      },
    });
    rows.push(...page.map((row) => ({ ...row, categoryConfidence: row.categoryConfidence === null ? null : Number(row.categoryConfidence) })));
    if (page.length < PAGE_SIZE) return rows;
    cursor = page[page.length - 1].id;
  }
}

async function apply(changes: PlannedChange[]): Promise<PlannedChange[]> {
  const applied: PlannedChange[] = [];
  for (const change of changes) {
    // Guarda no where: so grava se a linha continua como o plano a viu (ninguem categorizou nesse meio tempo).
    const result = await prisma.transaction.updateMany({
      where: { id: change.id, categoryLockedAt: null, categoryId: change.from.categoryId, subCategoryId: change.from.subCategoryId },
      data: {
        categoryId: change.to.categoryId,
        subCategoryId: change.to.subCategoryId,
        categorySource: 'rule',
        categoryConfidence: 1,
      },
    });
    if (result.count > 0) applied.push(change);
  }
  return applied;
}

async function undo(file: string): Promise<void> {
  const { changes } = parseUndoFile(readFileSync(file, 'utf8'));
  let restored = 0;
  for (const change of changes) {
    const result = await prisma.transaction.updateMany({
      where: { id: change.id, categoryId: change.to.categoryId, subCategoryId: change.to.subCategoryId },
      data: {
        categoryId: change.from.categoryId,
        subCategoryId: change.from.subCategoryId,
        categorySource: change.from.categorySource,
        categoryConfidence: change.from.categoryConfidence,
      },
    });
    restored += result.count;
  }
  console.log(`Desfeito: ${restored} de ${changes.length} linhas (as que o usuário mexeu depois ficam como estão).`);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(BACKFILL_HELP);
    return;
  }

  const args = parseBackfillArgs(argv);
  if (args.undoFile) {
    await undo(args.undoFile);
    return;
  }

  const categories = await prisma.category.findMany({
    where: { isSystem: true },
    select: { id: true, name: true, parentId: true },
  });
  const plan = planCategoryBackfill(await loadRows(args.userId), categories, { ownerNames: args.ownerNames });

  if (!args.apply) {
    console.log(formatBackfillReport(plan, { apply: false }));
    return;
  }

  const applied = await apply(plan.changes);
  const file = `backfill-categories-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({ version: 1, changes: applied }, null, 2));
  console.log(formatBackfillReport({ ...plan, changes: applied }, { apply: true }));
  console.log(`Arquivo para desfazer: ${file}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
