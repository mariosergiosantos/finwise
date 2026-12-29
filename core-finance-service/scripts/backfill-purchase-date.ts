/**
 * Data da compra original das parcelas do histórico (coluna purchase_date). Só preenche o que está vazio.
 *
 *   npm run backfill:purchase-date                (simulação, não grava)
 *   npm run backfill:purchase-date -- --apply     (grava)
 *
 * Lê as transações das contas de cartão com conexão ativa na Pluggy (somente leitura no banco).
 */
import { env } from '../src/config/env';
import { PluggyClient } from '../src/lib/pluggy.client';
import { prisma } from '../src/lib/prisma';
import { toCalendarDate } from '../src/modules/open-finance/open-finance.mappers';
import { planPurchaseDates } from '../src/modules/transactions/purchase-date-backfill';

async function bankPurchaseDates(): Promise<Map<string, string>> {
  const dates = new Map<string, string>();
  if (!env.PLUGGY_CLIENT_ID || !env.PLUGGY_CLIENT_SECRET) {
    console.log('Sem credencial da Pluggy: só as datas das outras parcelas serão usadas.');
    return dates;
  }

  const client = new PluggyClient({ baseUrl: env.PLUGGY_BASE_URL, clientId: env.PLUGGY_CLIENT_ID, clientSecret: env.PLUGGY_CLIENT_SECRET });
  const connections = await prisma.openFinanceConnection.findMany({ where: { status: 'active' }, select: { id: true } });
  const accounts = await prisma.account.findMany({
    where: { type: 'credit_card', connectionId: { in: connections.map((connection) => connection.id) }, externalId: { not: null } },
    select: { id: true, externalId: true },
  });

  for (const account of accounts) {
    try {
      for (const row of await client.listTransactions(account.externalId as string, {})) {
        const purchase = row.creditCardMetadata?.purchaseDate;
        if (purchase) dates.set(row.id, toCalendarDate(purchase).toISOString().slice(0, 10));
      }
    } catch (error) {
      console.warn(`Conta ${account.id} não lida:`, error instanceof Error ? error.message : error);
    }
  }
  return dates;
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const bankDates = await bankPurchaseDates();

  const rows = await prisma.transaction.findMany({
    where: { account: { type: 'credit_card' } },
    select: {
      id: true, accountId: true, externalId: true, description: true, amount: true,
      installmentNumber: true, installmentsTotal: true, purchaseDate: true,
    },
  });
  const changes = planPurchaseDates(
    rows.map((row) => ({
      ...row,
      accountId: row.accountId as string,
      amount: Number(row.amount),
      purchaseDate: row.purchaseDate?.toISOString().slice(0, 10) ?? null,
    })),
    bankDates,
  );

  if (apply) {
    for (const change of changes) {
      await prisma.transaction.updateMany({
        where: { id: change.id, purchaseDate: null },
        data: { purchaseDate: new Date(`${change.purchaseDate}T00:00:00Z`) },
      });
    }
  }
  console.log(`${apply ? 'Gravadas' : 'Simulação: seriam gravadas'} ${changes.length} datas de compra em ${rows.length} lançamentos de cartão.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
