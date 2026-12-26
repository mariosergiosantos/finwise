/**
 * Volta a contar nos totais os investimentos do historico (aplicacao = saida, resgate e rendimento = receita).
 *
 *   npm run backfill:investments                        (simulacao, nao grava)
 *   npm run backfill:investments -- --apply             (grava e salva o arquivo para desfazer)
 *   npm run backfill:investments -- --undo <arquivo>    (volta ao que era)
 *
 * Le as contas com conexao ativa na Pluggy (somente leitura).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { env } from '../src/config/env';
import { PluggyClient, type PluggyTransaction } from '../src/lib/pluggy.client';
import { prisma } from '../src/lib/prisma';
import { planInvestmentInclusion } from '../src/modules/transactions/investment-backfill';

const UNDO_FIELDS = {
  excludedFromTotals: true, exclusionReason: true, categoryId: true, subCategoryId: true, categorySource: true,
} as const;

async function bankTransactions(): Promise<Map<string, PluggyTransaction>> {
  const found = new Map<string, PluggyTransaction>();
  if (!env.PLUGGY_CLIENT_ID || !env.PLUGGY_CLIENT_SECRET) {
    console.log('Sem credencial da Pluggy: so o que ja esta marcado como investimento sera incluido.');
    return found;
  }

  const client = new PluggyClient({ baseUrl: env.PLUGGY_BASE_URL, clientId: env.PLUGGY_CLIENT_ID, clientSecret: env.PLUGGY_CLIENT_SECRET });
  const connections = await prisma.openFinanceConnection.findMany({ where: { status: 'active' }, select: { id: true } });
  const accounts = await prisma.account.findMany({
    where: { connectionId: { in: connections.map((connection) => connection.id) }, externalId: { not: null }, type: { not: 'investment' } },
    select: { id: true, externalId: true },
  });

  for (const account of accounts) {
    try {
      for (const row of await client.listTransactions(account.externalId as string, {})) found.set(row.id, row);
    } catch (error) {
      console.warn(`Conta ${account.id} nao lida:`, error instanceof Error ? error.message : error);
    }
  }
  return found;
}

async function undo(file: string): Promise<void> {
  const previous = JSON.parse(readFileSync(file, 'utf-8')) as { id: string; data: Record<string, never> }[];
  for (const { id, data } of previous) await prisma.transaction.updateMany({ where: { id }, data });
  console.log(`Desfeitos ${previous.length} lancamentos.`);
}

async function main(): Promise<void> {
  const undoIndex = process.argv.indexOf('--undo');
  if (undoIndex >= 0) return undo(process.argv[undoIndex + 1] as string);
  const apply = process.argv.includes('--apply');

  const rows = await prisma.transaction.findMany({
    where: { excludedFromTotals: true },
    include: { account: { select: { type: true, name: true } } },
  });
  const categories = (await prisma.category.findMany({ where: { isSystem: true }, select: { id: true, name: true, parentId: true } }))
    .map((category) => ({ id: category.id, name: category.name, parent_id: category.parentId }));
  const changes = planInvestmentInclusion(
    rows.map((row) => ({ ...row, accountType: row.account?.type ?? null })),
    await bankTransactions(),
    categories,
  );

  const byId = new Map(rows.map((row) => [row.id, row]));
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const lines = changes.map(({ id, category }) => {
    const row = byId.get(id)!;
    const target = category ? names.get(category.subCategoryId ?? category.categoryId) : '(mantem a categoria)';
    return {
      month: (row.billingMonth ?? row.transactionDate).toISOString().slice(0, 7),
      date: row.transactionDate.toISOString().slice(0, 10),
      type: row.type, amount: Number(row.amount), description: row.description, category: target ?? '?', userId: row.userId,
    };
  });

  const total = (items: typeof lines, type: string) =>
    items.filter((line) => line.type === type).reduce((sum, line) => sum + line.amount, 0).toFixed(2);
  const groupBy = (key: (line: (typeof lines)[number]) => string) => {
    const groups = new Map<string, typeof lines>();
    for (const line of lines) groups.set(key(line), [...(groups.get(key(line)) ?? []), line]);
    return [...groups].sort(([a], [b]) => a.localeCompare(b));
  };

  console.log(`Lancamentos que voltariam a contar: ${lines.length} (de ${rows.length} fora dos totais)`);
  console.log('\n--- por mes ---');
  for (const [month, items] of groupBy((line) => line.month)) console.log(`${month}  n=${items.length}  receita=${total(items, 'income')}  saida=${total(items, 'expense')}`);
  console.log('\n--- por categoria e descricao ---');
  for (const [key, items] of groupBy((line) => `${line.type} | ${line.category} | ${line.description.replace(/\d+/g, '#').slice(0, 50)}`)) {
    console.log(`${key}  n=${items.length}  total=${total(items, items[0]!.type)}`);
  }

  if (!apply) return console.log('\nSimulacao: nada foi gravado.');

  const file = `backfill-investments-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const before = await prisma.transaction.findMany({ where: { id: { in: changes.map((c) => c.id) } }, select: { id: true, ...UNDO_FIELDS } });
  writeFileSync(file, JSON.stringify(before.map(({ id, ...data }) => ({ id, data }))));

  for (const { id, category } of changes) {
    const row = byId.get(id)!;
    await prisma.transaction.updateMany({
      where: { id, excludedFromTotals: true },
      data: {
        excludedFromTotals: false,
        // A ponta de um movimento continua reconhecida como investimento; no lancamento do banco o motivo deixa de existir.
        exclusionReason: row.investmentMovementId ? 'investment' : null,
        ...(category ? { ...category, categorySource: 'provider' } : {}),
      },
    });
  }
  console.log(`\nGravados ${changes.length} lancamentos. Para desfazer: npm run backfill:investments -- --undo ${file}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
