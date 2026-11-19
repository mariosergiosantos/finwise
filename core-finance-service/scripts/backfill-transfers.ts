/**
 * Histórico de transferências fora dos totais.
 *
 *   npm run backfill:transfers -- --user <id>                 (dry-run, não grava)
 *   npm run backfill:transfers -- --user <id> --apply         (grava + backfill-transfers-<ts>.json)
 *   npm run backfill:transfers -- --user <id> --undo <arq>    (desfaz o que o --apply marcou)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../src/lib/prisma';
import {
  BACKFILL_HELP,
  classifyExclusionReason,
  formatReport,
  parseBackfillArgs,
} from '../src/modules/transfer-detection/backfill-report';
import { transferDetectionService } from '../src/modules/transfer-detection/transfer-detection.service';

const UNDO_WARNING =
  'ATENÇÃO: o --undo não registra descarte. O sync do Open Finance reexecuta a detecção nos últimos 7 dias, ' +
  'então os pares da última semana podem ser marcados de novo no próximo sync.';

async function classifyLegacyReasons(userId: string): Promise<string[]> {
  const rows = await prisma.transaction.findMany({
    where: { userId, excludedFromTotals: true, exclusionReason: null },
    select: {
      id: true,
      transferGroupId: true,
      goalContributionId: true,
      description: true,
      type: true,
      account: { select: { type: true } },
    },
  });
  const changed: string[] = [];
  for (const row of rows) {
    const reason = classifyExclusionReason({
      transferGroupId: row.transferGroupId,
      goalContributionId: row.goalContributionId,
      description: row.description,
      type: row.type,
      accountType: row.account?.type ?? 'checking',
    });
    if (!reason) continue;
    // Guarda no where: só preenche se ainda estiver sem motivo.
    await prisma.transaction.updateMany({
      where: { id: row.id, userId, excludedFromTotals: true, exclusionReason: null },
      data: { exclusionReason: reason },
    });
    changed.push(row.id);
  }
  return changed;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(BACKFILL_HELP);
    return;
  }

  let args;
  try {
    args = parseBackfillArgs(argv);
  } catch (error) {
    console.error(`Erro: ${(error as Error).message}\n\n${BACKFILL_HELP}`);
    process.exitCode = 1;
    return;
  }

  if (args.undoFile) {
    const parsed = JSON.parse(readFileSync(args.undoFile, 'utf8')) as { changedTransactionIds?: string[] };
    const ids = parsed.changedTransactionIds ?? [];
    await transferDetectionService.undo(args.userId as string, ids);
    console.log(`Desfeito: ${ids.length} transações revisadas em ${args.undoFile}.`);
    console.log(UNDO_WARNING);
    return;
  }

  if (!args.userId) {
    console.error(`Erro: informe --user <id>.\n\n${BACKFILL_HELP}`);
    process.exitCode = 1;
    return;
  }

  const report = await transferDetectionService.detectForUser(args.userId, { apply: args.apply });
  console.log(formatReport(report));

  if (args.apply) {
    const classifiedTransactionIds = await classifyLegacyReasons(args.userId);
    const file = `backfill-transfers-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    writeFileSync(
      file,
      JSON.stringify({ userId: args.userId, changedTransactionIds: report.changedTransactionIds, classifiedTransactionIds }, null, 2),
    );
    console.log(`\nMotivos preenchidos em linhas antigas: ${classifiedTransactionIds.length}`);
    console.log(`Arquivo para desfazer: ${file}`);
  } else {
    console.log('\nNada foi gravado. Use --apply para gravar.');
  }
}

main()
  .catch((error) => {
    console.error('Falha no backfill:', (error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
