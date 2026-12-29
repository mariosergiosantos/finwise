/**
 * Vincula, no histórico, estornos e devoluções de Pix aos lançamentos originais.
 *
 *   npm run backfill:refunds -- --user <id>                 (simulação, não grava)
 *   npm run backfill:refunds -- --user <id> --apply         (grava + backfill-refunds-<ts>.json)
 *   npm run backfill:refunds -- --user <id> --undo <arq>    (desfaz o que o --apply vinculou)
 *
 * O --undo não trava os lançamentos: a sincronização volta a vincular os dos últimos 40 dias. Para impedir de vez,
 * desfaça pelo app.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { prisma } from '../src/lib/prisma';
import { refundService, type RefundItem } from '../src/modules/refunds/refund.service';
import { parseBackfillArgs } from '../src/modules/transfer-detection/backfill-report';

const undoFileSchema = z.object({
  userId: z.string().uuid(),
  pairs: z.array(z.object({ refundId: z.string().uuid(), originalId: z.string().uuid() })),
});
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const line = (item: RefundItem) => `${item.date}  ${brl.format(item.amount)}  ${item.description.slice(0, 50)}  [${item.accountName}]`;

async function main(): Promise<void> {
  const args = parseBackfillArgs(process.argv.slice(2));
  if (!args.userId) throw new Error('informe --user <id>');

  if (args.undoFile) {
    const undo = undoFileSchema.parse(JSON.parse(readFileSync(args.undoFile, 'utf8')));
    if (undo.userId !== args.userId) throw new Error('o arquivo é de outro usuário');
    console.log(`Vínculos desfeitos: ${await refundService.undo(args.userId, undo.pairs)} de ${undo.pairs.length}`);
    return;
  }

  const { pairs } = await refundService.detectForUser(args.userId, { apply: args.apply });
  for (const { refund, original } of pairs) console.log(`- original: ${line(original)}\n  voltou:   ${line(refund)}`);
  const total = pairs.reduce((sum, pair) => sum + pair.refund.amount, 0);
  console.log(`\n${pairs.length} vínculo(s), ${brl.format(total)}.`);

  if (!args.apply) {
    console.log('Nada foi gravado. Use --apply para gravar.');
    return;
  }
  const file = `backfill-refunds-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const content = JSON.stringify(
    { userId: args.userId, pairs: pairs.map(({ refund, original }) => ({ refundId: refund.id, originalId: original.id })) }, null, 2,
  );
  try {
    writeFileSync(file, content);
    console.log(`Arquivo para desfazer: ${file}`);
  } catch (error) {
    console.error(`Já gravado no banco, mas o arquivo falhou (${(error as Error).message}). Guarde este conteúdo:\n${content}`);
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error('Falha no backfill:', (error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
