/**
 * Cria regras do usuário a partir do que um backfill de categorias reclassificou.
 *
 *   npm run learn:category-rules -- --user <id> --from <backfill-categories-*.json>          (dry-run)
 *   npm run learn:category-rules -- --user <id> --from <arquivo> --apply                     (grava + learn-rules-<ts>.json)
 *   npm run learn:category-rules -- --undo <learn-rules-*.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../src/lib/prisma';
import { parseUndoFile } from '../src/modules/categorization/category-backfill';
import { ruleKey } from '../src/modules/categorization/categorization-rule.service';
import {
  LEARN_HELP,
  formatRuleLearningReport,
  parseLearnArgs,
  parseLearnUndoFile,
  planRuleLearning,
  type LearnRow,
} from '../src/modules/categorization/category-rule-learning';

async function undo(file: string): Promise<void> {
  const { userId, rules } = parseLearnUndoFile(readFileSync(file, 'utf8'));
  let removed = 0;
  for (const rule of rules) {
    // Casa tudo (inclusive a categoria): regra que o usuario mudou depois fica como esta.
    const result = await prisma.categorizationRule.deleteMany({
      where: { userId, merchantKey: rule.merchantKey, type: rule.type, categoryId: rule.categoryId, subCategoryId: rule.subCategoryId },
    });
    removed += result.count;
  }
  console.log(`Removidas ${removed} de ${rules.length} regras.`);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(LEARN_HELP);
    return;
  }

  const args = parseLearnArgs(argv);
  if (args.undoFile) {
    await undo(args.undoFile);
    return;
  }
  const userId = args.userId as string;

  const seedIds = new Set(args.from.flatMap((file) => parseUndoFile(readFileSync(file, 'utf8')).changes.map((change) => change.id)));

  const seedRows = await prisma.transaction.findMany({
    where: { userId, id: { in: [...seedIds] } },
    select: { merchantKey: true },
  });
  const keys = [...new Set(seedRows.flatMap((row) => (row.merchantKey ? [row.merchantKey] : [])))];

  const [rows, existingRules] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId, merchantKey: { in: keys } },
      select: { id: true, merchantKey: true, type: true, description: true, categoryId: true, subCategoryId: true },
    }),
    prisma.categorizationRule.findMany({ where: { userId, merchantKey: { in: keys } }, select: { merchantKey: true, type: true } }),
  ]);

  const plan = planRuleLearning(
    seedIds,
    rows satisfies LearnRow[],
    new Set(existingRules.map((rule) => ruleKey(rule.type, rule.merchantKey))),
  );

  if (!args.apply) {
    console.log(formatRuleLearningReport(plan, { apply: false }));
    return;
  }

  const created = await prisma.categorizationRule.createMany({
    data: plan.rules.map((rule) => ({
      userId,
      merchantKey: rule.merchantKey,
      type: rule.type,
      categoryId: rule.categoryId,
      subCategoryId: rule.subCategoryId,
    })),
    skipDuplicates: true,
  });

  const file = `learn-rules-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({
    version: 1,
    userId,
    rules: plan.rules.map(({ merchantKey, type, categoryId, subCategoryId }) => ({ merchantKey, type, categoryId, subCategoryId })),
  }, null, 2));
  console.log(formatRuleLearningReport(plan, { apply: true }));
  console.log(`Regras criadas: ${created.count}. Arquivo para desfazer: ${file}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
