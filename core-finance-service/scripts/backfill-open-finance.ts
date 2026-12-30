/**
 * Relê o histórico inteiro das contas conectadas e corrige o que ficou diferente do banco: linha que nunca chegou,
 * compra em dólar gravada pelo valor original, parcela do cartão fora dos totais, juros de COE na categoria errada e
 * linha que o banco apagou (confirmada pelo id).
 *
 *   npm run backfill:open-finance -- --user <id>                 (simulação, não grava)
 *   npm run backfill:open-finance -- --user <id> --apply         (grava + backfill-open-finance-<ts>.json)
 *   npm run backfill:open-finance -- --user <id> --undo <arq>    (volta ao que era)
 *
 * Depois dele rode `backfill:refunds` e `backfill:transfers`: as linhas novas podem ter par.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { env } from '../src/config/env';
import { PluggyClient } from '../src/lib/pluggy.client';
import { prisma } from '../src/lib/prisma';
import { applyReread, readHistory, undoReread, type LocalTransaction } from '../src/modules/open-finance/open-finance-reread';
import { getOpenFinance } from '../src/modules/open-finance/open-finance.container';
import { mapTransaction } from '../src/modules/open-finance/open-finance.mappers';
import { parseBackfillArgs } from '../src/modules/transfer-detection/backfill-report';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
type Line = Pick<LocalTransaction, 'transactionDate' | 'type' | 'description'> & { amount: unknown };
const line = (row: Line) => `${row.transactionDate.toISOString().slice(0, 10)}  ${brl.format(Number(row.amount))}  ${row.type}  ${row.description.slice(0, 50)}`;

async function main(): Promise<void> {
  const args = parseBackfillArgs(process.argv.slice(2));
  if (!args.userId) throw new Error('informe --user <id>');
  const { userId } = args;

  if (args.undoFile) {
    const undone = await undoReread(userId, readFileSync(args.undoFile, 'utf8'));
    console.log(`Desfeito: ${undone.created} criada(s), ${undone.changed} alterada(s), ${undone.removed} removida(s).`);
    return;
  }

  if (!env.PLUGGY_CLIENT_ID || !env.PLUGGY_CLIENT_SECRET) throw new Error('sem credencial da Pluggy no ambiente');
  const pluggy = new PluggyClient({ baseUrl: env.PLUGGY_BASE_URL, clientId: env.PLUGGY_CLIENT_ID, clientSecret: env.PLUGGY_CLIENT_SECRET });
  const plans = await readHistory(userId, pluggy);

  for (const { account, missing, changes, gone } of plans) {
    if (gone.length > 20) console.warn(`\nATENÇÃO: ${gone.length} linhas de ${account.name} sumiram do banco. Confira antes de gravar.`);
    if (missing.length + changes.length + gone.length === 0) continue;
    console.log(`\n${account.name}`);
    for (const source of missing) console.log(`  + falta no app:     ${line(mapTransaction(source))}`);
    for (const { row, data } of changes) {
      const parts = [
        data.amount === undefined ? null : `valor ${brl.format(data.amount)}`,
        data.excludedFromTotals === false ? 'volta a contar' : null,
        data.categoryId ? 'categoria de rendimento ou imposto' : null,
      ];
      console.log(`  ~ corrige:          ${line(row)}  -> ${parts.filter(Boolean).join(', ')}`);
    }
    for (const row of gone) console.log(`  - o banco apagou:   ${line(row)}${row.excludedFromTotals ? '  (já fora dos totais)' : ''}`);
  }
  const count = (key: 'missing' | 'changes' | 'gone') => plans.reduce((sum, plan) => sum + plan[key].length, 0);
  console.log(`\n${plans.length} conta(s): ${count('missing')} a criar, ${count('changes')} a corrigir, ${count('gone')} a remover.`);

  if (!args.apply) {
    console.log('Nada foi gravado. Use --apply para gravar.');
    return;
  }
  const file = `backfill-open-finance-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  // Sem o arquivo nada e gravado: a primeira escrita vem antes de tocar no banco.
  await applyReread(userId, plans, getOpenFinance().sync, (content) => writeFileSync(file, content));
  console.log(`Gravado. Arquivo para desfazer: ${file}`);
}

main()
  .catch((error) => {
    console.error('Falha na releitura:', (error as Error).message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    // O categorizador e a notificacao abrem conexao com o Redis, que seguraria o processo.
    process.exit();
  });
