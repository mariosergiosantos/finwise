import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolveDataScope, scopeQuerySchema } from '../../lib/data-scope';
import { invoiceService } from '../invoices/invoice.service';
import { bulkTransactionSchema, importDuplicatesSchema, listTransactionsSchema, statsQuerySchema, transferSchema } from './transaction.schema';
import { findImportDuplicates } from './import-duplicates';
import { cardInvoiceBillingDate } from '../../lib/card-billing';
import { assertAccountsOwnedBy } from '../../lib/account-ownership';
import { buildTransactionsCsv } from './transaction-csv';
import { transactionService, type LimitReachedResult } from './transaction.service';
import { transactionBatchService, type BatchAction } from './transaction-batch.service';
import { transferService } from './transfer.service';

/** Corpo do 402 da cota mensal: o mesmo ao criar e ao mover uma transacao para um mes cheio. */
function limitReachedBody(result: LimitReachedResult) {
  return {
    message: `Limite de ${result.limit} transacoes por mes atingido no plano atual.`,
    featureKey: result.featureKey,
    current: result.current,
    limit: result.limit,
    upgradeHint: 'Faca upgrade para o plano Pro em GET /plans.',
  };
}

export class TransactionController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const filters = listTransactionsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };
    const scope = await resolveDataScope(userId, filters.scope);
    return reply.send(await transactionService.list(scope, filters));
  }

  static async exportCsv(request: FastifyRequest, reply: FastifyReply) {
    const filters = listTransactionsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };
    const scope = await resolveDataScope(userId, filters.scope);
    const { rows, truncated } = await transactionService.exportRows(scope, filters);
    const csv = buildTransactionsCsv(rows);
    const today = new Date().toISOString().slice(0, 10);

    return reply
      // Passou do teto: o app avisa que o arquivo esta incompleto e sugere filtrar por periodo.
      .header('X-Export-Truncated', truncated ? 'true' : 'false')
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="finwise-transacoes-${today}.csv"`)
      .header('Cache-Control', 'no-store')
      .send(csv);
  }

  static async upload(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    // Mesma regra de /invoices/parse: sem consentimento, nada do arquivo chega ao ai-service.
    const hasConsent = await invoiceService.checkAiConsent(userId);
    if (!hasConsent) {
      return reply.status(403).send({
        message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
        code: 'AI_PROCESSING_DISABLED',
      });
    }

    const file = await request.file();
    if (!file) return reply.status(400).send({ message: 'No file provided.' });

    const buffer = await file.toBuffer();
    const result = await transactionService.processUpload(userId, buffer, file.mimetype, file.filename, request.log as any);
    return reply.send(result);
  }

  static async getAnalytics(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { scope } = scopeQuerySchema.parse(request.query ?? {});
    return reply.send(await transactionService.getAnalytics(await resolveDataScope(userId, scope)));
  }

  static async stats(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { scope, month, year } = statsQuerySchema.parse(request.query ?? {});
    return reply.send(await transactionService.stats(await resolveDataScope(userId, scope), month, year));
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const filters = listTransactionsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };
    const scope = await resolveDataScope(userId, filters.scope);
    return reply.send(await transactionService.summary(scope, filters));
  }

  static async create(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const result = await transactionService.create(userId, request.body as any);
    if ('limitReached' in result) {
      return reply.status(402).send(limitReachedBody(result));
    }
    return reply.status(201).send(result);
  }

  static async transfer(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const result = await transferService.create(userId, transferSchema.parse(request.body));

    if ('connectedAccount' in result) {
      return reply.status(409).send({
        message: 'Contas conectadas ao banco nao aceitam transferencia manual: o saldo vem do banco.',
      });
    }
    return reply.status(201).send(result);
  }

  /** Quais linhas de um arquivo a pessoa ja tem lancadas (por conta, dia, valor, tipo e descricao). */
  static async importDuplicates(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { accountId, billingDate, referenceMonth, referenceYear, items } = importDuplicatesSchema.parse(request.body);

    if (accountId) await assertAccountsOwnedBy(userId, [accountId]);

    // O hub manda so o mes/ano escolhidos para a fatura; o vencimento pelo ciclo e calculado aqui.
    let invoiceDue = billingDate;
    if (referenceMonth && referenceYear) {
      const reference = `${referenceYear}-${String(referenceMonth).padStart(2, '0')}-01`;
      invoiceDue = (await cardInvoiceBillingDate(userId, { accountId, transactionDate: reference })) ?? reference;
    }

    return reply.send({ duplicates: await findImportDuplicates(userId, accountId ?? null, items, invoiceDue) });
  }

  static async bulk(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const parsedBody = bulkTransactionSchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({ message: 'Categoria e subcategoria sao obrigatorias para importar transacoes.' });
    }

    const { transactions, importedFileId, importedFile } = parsedBody.data;

    try {
      const result = await transactionService.bulk(userId, transactions, importedFileId, importedFile, request.log as any);
      if ('limitReached' in result) {
        const message = result.remaining !== undefined
          ? `Esta operacao adicionaria ${transactions.length} transacoes, mas restam apenas ${result.remaining} no limite do mes.`
          : `Limite de ${result.limit} transacoes por mes atingido no plano atual.`;

        return reply.status(402).send({
          message,
          featureKey: result.featureKey,
          current: result.current,
          limit: result.limit,
          ...(result.remaining !== undefined ? { remaining: result.remaining } : {}),
          upgradeHint: 'Faca upgrade para o plano Pro em GET /plans.',
        });
      }

      if ('validationError' in result) {
        return reply.status(400).send({
          message: result.message,
          ...(result.index !== undefined ? { index: result.index } : {}),
        });
      }

      return reply.status(201).send(result);
    } catch (error: any) {
      if (error.statusCode) {
        return reply.status(error.statusCode).send({
          message: error.message,
          ...(typeof error.errorCode === 'string' ? { code: error.errorCode } : {}),
        });
      }
      request.log.error({ error: error.message, stack: error.stack }, 'Error in bulk transaction creation');
      return reply.status(500).send({ message: 'Erro ao salvar transacoes em lote' });
    }
  }

  static async batch(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    return reply.send(await transactionBatchService.run(userId, request.body as BatchAction));
  }

  static async update(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string };
    const { sub: userId } = request.user as { sub: string };
    const result = await transactionService.update(id, userId, request.body as any);
    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Transaction not found' });
    }
    if ('transferLocked' in result) {
      return reply.status(409).send({ message: 'Transferencias nao podem ser editadas. Exclua e crie de novo.' });
    }
    if ('balanceAdjustmentLocked' in result) {
      return reply.status(409).send({
        message: 'Ajuste de saldo não pode virar lançamento comum. Para corrigir, use "Ajustar saldo" na conta.',
      });
    }
    if ('limitReached' in result) {
      return reply.status(402).send(limitReachedBody(result));
    }
    return reply.send(result);
  }

  static async applyCategoryToSimilar(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string };
    const { sub: userId } = request.user as { sub: string };
    const result = await transactionService.applyCategoryToSimilar(id, userId);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Transaction not found' });
    }
    if ('noCategory' in result) {
      return reply.status(409).send({ message: 'A transacao precisa ter categoria para ser aplicada as semelhantes.' });
    }
    return reply.send(result);
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string };
    const { sub: userId } = request.user as { sub: string };
    const result = await transactionService.delete(id, userId);

    if ('readOnly' in result) {
      return reply.status(409).send({ message: 'Transacao conectada ao banco nao pode ser excluida.' });
    }
    if ('conflict' in result) {
      return reply.status(409).send({ message: 'Este lançamento é um aporte ou resgate de investimento. Exclua antes os movimentos posteriores do investimento.' });
    }
    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Transaction not found' });
    }
    return reply.status(204).send();
  }
}
