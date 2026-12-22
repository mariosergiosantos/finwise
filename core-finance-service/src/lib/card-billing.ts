import { invoiceDueDate } from '../modules/accounts/card-cycle';
import { prisma } from './prisma';

/**
 * Cartao MANUAL com ciclo (fechamento e vencimento): a compra cai na fatura que vence no dia
 * calculado, em vez do dia da compra. Devolve `undefined` nas demais contas: cartao conectado usa as
 * faturas do banco e, sem ciclo, vale a data da compra.
 */
export async function cardInvoiceBillingDate(
  userId: string,
  input: { accountId?: string | null; transactionDate: string },
): Promise<string | undefined> {
  if (!input.accountId) return undefined;

  const account = await prisma.account.findFirst({
    where: { id: input.accountId, userId },
    select: { type: true, source: true, closingDay: true, dueDay: true },
  });
  if (!account || account.type !== 'credit_card' || account.source !== 'manual') return undefined;
  if (account.closingDay === null || account.dueDay === null) return undefined;

  return invoiceDueDate(input.transactionDate, account.closingDay, account.dueDay);
}
