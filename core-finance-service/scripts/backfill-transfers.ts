/**
 * Histórico de transferências fora dos totais.
 *
 *   npm run backfill:transfers -- --user <id>                 (dry-run, não grava)
 *   npm run backfill:transfers -- --user <id> --apply         (grava + backfill-transfers-<ts>.json)
 *   npm run backfill:transfers -- --user <id> --undo <arq>    (desfaz o que o --apply marcou)
 */
import { AUTO_DETECTION_WINDOW_DAYS } from '../src/modules/transfer-detection/transfer-detection.constants';
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../src/lib/prisma';
import {
  BACKFILL_HELP,
  classifyExclusionReason,
  formatReport,
  parseBackfillArgs,
} from '../src/modules/transfer-detection/backfill-report';
import { parseUndoFile, runApply } from '../src/modules/transfer-detection/backfill-flow';
import { transferDetectionService } from '../src/modules/transfer-detection/transfer-detection.service';

const UNDO_WARNING =
  `ATENÇÃO: o --undo não registra descarte. O sync do Open Finance reexecuta a detecção nos últimos ${AUTO_DETECTION_WINDOW_DAYS} dias, ` +
  'então os pares desse período podem ser marcados de novo no próximo sync. ' +
  'A importação de arquivo só procura pares para as linhas que acabou de gravar e não remarca os pares desfeitos.';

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
    let undo;
    try {
      undo = parseUndoFile(readFileSync(args.undoFile, 'utf8'), args.userId as string);
    } catch (error) {
      console.error(`Erro: ${(error as Error).message}`);
      process.exitCode = 1;
      return;
    }
    await transferDetectionService.undo(args.userId as string, undo.changedTransactionIds);
    console.log(`Desfeito: ${undo.changedTransactionIds.length} transações revisadas em ${args.undoFile}.`);
    if (undo.legacyLabeledTransactionIds.length > 0) {
      console.log(
        `Nota: ${undo.legacyLabeledTransactionIds.length} rótulos de motivo em linhas que já estavam fora dos totais ` +
          'NÃO foram revertidos (as linhas continuam fora dos totais, só o motivo foi preenchido).',
      );
    }
    console.log(UNDO_WARNING);
    return;
  }

  if (!args.userId) {
    console.error(`Erro: informe --user <id>.\n\n${BACKFILL_HELP}`);
    process.exitCode = 1;
    return;
  }

  if (args.apply) {
    const result = await runApply(args.userId, {
      detect: (id) => transferDetectionService.detectForUser(id, { apply: true }),
      classify: classifyLegacyReasons,
      writeFile: (file, data) => writeFileSync(file, data),
      printFallback: (text) => console.error(text),
      now: () => new Date(),
    });
    console.log(formatReport(result.report));
    console.log(`\nArquivo para desfazer: ${result.file}`);
    if (result.classifyError) {
      console.error(`Falha ao classificar motivos antigos: ${result.classifyError.message}`);
      console.error(`A detecção já foi gravada; para desfazer use --undo ${result.file}`);
      process.exitCode = 1;
      return;
    }
    console.log(`Motivos preenchidos em linhas antigas: ${result.legacyLabeledTransactionIds.length} (o --undo não os reverte)`);
  } else {
    const report = await transferDetectionService.detectForUser(args.userId, { apply: false });
    console.log(formatReport(report));
    console.log('\nNada foi gravado. Use --apply para gravar.');
  }
}

main()
  .catch((error) => {
    console.error('Falha no backfill:', (error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
