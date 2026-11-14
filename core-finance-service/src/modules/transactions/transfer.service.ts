import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { assertAccountsOwnedBy } from '../../lib/account-ownership';
import { prisma } from '../../lib/prisma';
import type { transferSchema } from './transaction.schema';

export type ConnectedAccountResult = { connectedAccount: true };

/**
 * Transferencia entre contas proprias (ex.: pagar a fatura do cartao com a conta corrente).
 * Antes nao existia: mover dinheiro virava um gasto e uma receita, e o paliativo ("nao contar
 * nos totais") so aparecia na edicao.
 *
 * Sao duas transacoes ligadas por `transferGroupId`: uma saida na conta de origem e uma entrada
 * na de destino. Ficam fora dos totais (gasto, receita, orcamento, regra 50-30-20) mas movem o
 * saldo das contas, que soma tudo o que esta confirmado.
 */
export class TransferService {
  async create(
    userId: string,
    input: z.infer<typeof transferSchema>,
  ): Promise<{ transferGroupId: string; outflow: unknown; inflow: unknown } | ConnectedAccountResult> {
    await assertAccountsOwnedBy(userId, [input.fromAccountId, input.toAccountId]);

    const accounts = await prisma.account.findMany({
      where: { userId, id: { in: [input.fromAccountId, input.toAccountId] } },
      select: { id: true, name: true, source: true },
    });

    // Conta conectada usa o saldo do banco (ja contem o movimento): um lancamento manual nao
    // mudaria o saldo mostrado e a proxima sincronizacao o duplicaria.
    if (accounts.some((account) => account.source === 'open_finance')) {
      return { connectedAccount: true };
    }

    const from = accounts.find((account) => account.id === input.fromAccountId);
    const to = accounts.find((account) => account.id === input.toAccountId);
    const note = input.description ? ` · ${input.description}` : '';
    const date = new Date(input.date);
    const transferGroupId = randomUUID();

    const shared = {
      userId,
      amount: input.amount,
      status: 'confirmed' as const,
      transactionDate: date,
      billingDate: date,
      excludedFromTotals: true,
      transferGroupId,
    };
    const include = { account: { select: { id: true, name: true, type: true } } };

    const [outflow, inflow] = await prisma.$transaction([
      prisma.transaction.create({
        data: { ...shared, type: 'expense', accountId: input.fromAccountId, description: `Transferência para ${to?.name ?? 'outra conta'}${note}` },
        include,
      }),
      prisma.transaction.create({
        data: { ...shared, type: 'income', accountId: input.toAccountId, description: `Transferência de ${from?.name ?? 'outra conta'}${note}` },
        include,
      }),
    ]);

    return {
      transferGroupId,
      outflow: { ...outflow, amount: Number(outflow.amount), date: outflow.transactionDate },
      inflow: { ...inflow, amount: Number(inflow.amount), date: inflow.transactionDate },
    };
  }
}

export const transferService = new TransferService();
