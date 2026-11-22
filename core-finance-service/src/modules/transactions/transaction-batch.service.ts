import { prisma } from '../../lib/prisma';
import type { batchTransactionsSchema } from './transaction.schema';
import { transactionService } from './transaction.service';
import type { z } from 'zod';

export type BatchAction = z.infer<typeof batchTransactionsSchema>;
export type SkipReason = 'notFound' | 'readOnly' | 'conflict' | 'transferLocked';
export interface BatchResult {
  done: number;
  skipped: Array<{ id: string; reason: SkipReason }>;
}

/**
 * Ações em lote nas transações selecionadas. Cada item passa pelo MESMO caminho da ação individual
 * (`delete` e `update` do TransactionService), então valem as regras de sempre: ponta de transferência,
 * aporte em meta ou em investimento, lançamento do banco, alerta de orçamento e aprendizado de
 * categoria. O que não puder ser feito vira "ignorada" com o motivo e o resto segue: um item
 * recusado não derruba o lote.
 */
export class TransactionBatchService {
  async run(userId: string, action: BatchAction): Promise<BatchResult> {
    // Categoria invalida recusa o lote inteiro (400) antes de tocar em qualquer item: sem isto cada
    // lancamento era "descategorizado" e contado como feito (TX-03).
    if (action.action === 'categorize') {
      await transactionService.assertCategoryChoice(userId, {
        categoryId: action.categoryId,
        subCategoryId: action.subCategoryId,
      });
    }

    const owned = await prisma.transaction.findMany({
      where: { userId, id: { in: action.ids } },
      select: { id: true },
    });
    const ownedIds = new Set(owned.map((row) => row.id));

    const result: BatchResult = { done: 0, skipped: [] };
    for (const id of action.ids) {
      if (!ownedIds.has(id)) {
        result.skipped.push({ id, reason: 'notFound' });
        continue;
      }

      const reason = action.action === 'delete' ? await this.deleteOne(userId, id) : await this.categorizeOne(userId, id, action);
      if (reason) result.skipped.push({ id, reason });
      else result.done += 1;
    }

    return result;
  }

  private async deleteOne(userId: string, id: string): Promise<SkipReason | null> {
    const outcome = await transactionService.delete(id, userId);
    if ('readOnly' in outcome) return 'readOnly';
    if ('conflict' in outcome) return 'conflict';
    // A transacao existia ao montar o lote: se agora nao existe, saiu junto com a outra ponta da
    // transferencia (ou do aporte) que tambem estava selecionada. Conta como feita.
    return null;
  }

  private async categorizeOne(
    userId: string,
    id: string,
    action: Extract<BatchAction, { action: 'categorize' }>,
  ): Promise<SkipReason | null> {
    const outcome = await transactionService.update(id, userId, {
      categoryId: action.categoryId,
      subCategoryId: action.subCategoryId,
    });
    if ('notFound' in outcome) return 'notFound';
    if ('transferLocked' in outcome) return 'transferLocked';
    return null;
  }
}

export const transactionBatchService = new TransactionBatchService();
