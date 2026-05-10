import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { listTransactionsSchema } from './transaction.schema';
import { TransactionAIService, ExtractedTransaction } from './transactions.ai.service';
import { InvoiceParserService } from '../invoices/invoice.parser.service';
import { FileParser } from '../../lib/file-parser';
import { DEFAULT_CATEGORIES } from './categories';

let aiService: TransactionAIService | null = null;
let parserService: InvoiceParserService | null = null;

function getAIService() {
  if (!aiService) {
    aiService = new TransactionAIService();
  }
  return aiService;
}

function getParserService() {
  if (!parserService) {
    parserService = new InvoiceParserService();
  }
  return parserService;
}

export class TransactionController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listTransactionsSchema> }>,
    reply: FastifyReply
  ) {
    const { page, limit, category_id, sub_category, account, status, month, year, search, type } = listTransactionsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };

    const skip = (page - 1) * limit;

    const where: any = {
      userId,
    };

    if (year && month) {
      const startDate = new Date(Date.UTC(year, month - 1, 1));
      const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
      where.billingDate = { gte: startDate, lte: endDate };
    } else if (year) {
      const startDate = new Date(Date.UTC(year, 0, 1));
      const endDate = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
      where.billingDate = { gte: startDate, lte: endDate };
    }

    if (category_id) where.category = category_id;
    if (sub_category) where.subCategory = sub_category;
    if (account) where.account = account;
    if (status) where.status = status;
    if (type) where.type = type;
    if (search) where.description = { contains: search, mode: 'insensitive' };

    const [data, count] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { billingDate: 'desc' },
        skip,
        take: limit,
      }),
      prisma.transaction.count({ where }),
    ]);

    const result = data.map(t => ({
      ...t,
      date: t.transactionDate,
      category_name: t.category, // Mapeamento retrocompatível
      amount: Number(t.amount), // Convertendo decimal
    }));

    return reply.send({ data: result, meta: { page, limit, total: count } });
  }

  static async upload(request: FastifyRequest, reply: FastifyReply) {
    const file = await request.file();
    if (!file) return reply.status(400).send({ message: 'No file provided.' });

    const { sub: userId } = request.user as { sub: string };

    request.log.info({ filename: file.filename }, 'Processing file upload');

    const buffer = await file.toBuffer();
    let extractedTransactions: ExtractedTransaction[] = [];

    try {
      const parsed = await getParserService().parse(buffer, file.mimetype, file.filename);
      extractedTransactions = parsed.map(p => ({
        description: p.rawDescription,
        amount: p.rawAmount, // centavos
        date: p.date,
      }));
      request.log.debug({ count: extractedTransactions.length }, 'Transactions extracted via parser');
    } catch (err) {
      request.log.warn({ error: (err as any)?.message }, 'Parser determinístico falhou, tentando via IA...');
    }

    if (extractedTransactions.length === 0) {
      const text = await FileParser.extractTextFromBuffer(buffer, file.filename);
      extractedTransactions = await getAIService().extractTransactionsFromText(text);
      extractedTransactions = extractedTransactions.map(t => ({
        ...t,
        amount: Math.round(t.amount * 100)
      }));
      request.log.debug({ count: extractedTransactions.length }, 'Transactions extracted via AI');
    }

    // Como as categorias nativas não existem no DB, usamos as Default
    const categories = DEFAULT_CATEGORIES;

    // O aiService foi atualizado para não exigir mais o client do Supabase
    const categorized = await getAIService().categorizeTransactionsBatch(
      extractedTransactions,
      userId,
      null as any, // Substituído no AI Service se precisar
      categories
    );

    // 1. Criar registro do arquivo importado
    const importedFile = await prisma.importedFile.create({
      data: {
        userId,
        fileName: file.filename,
        fileType: file.mimetype,
        status: 'completed',
        transactionsCount: categorized.length,
        totalAmount: categorized.reduce((sum, t) => sum + (Math.abs(t.amount) / 100), 0),
      }
    });

    const results = [];

    for (const trans of categorized) {
      try {
        const txDate = new Date(trans.date || new Date().toISOString().split('T')[0]);
        const trx = await prisma.transaction.create({
          data: {
            userId,
            amount: Math.abs(trans.amount) / 100, // Reais
            type: trans.type as any,
            transactionDate: txDate,
            billingDate: txDate,
            description: trans.description,
            status: 'confirmed',
            category: trans.categoryName,
            subCategory: trans.subCategoryName,
            importedFileId: importedFile.id, // VINCULADO!
          }
        });

        results.push({
          transactionId: trx.id,
          description: trans.description,
          suggestedCategory: trans.categoryName,
          suggestedSubCategory: trans.subCategoryName,
          confidence: trans.confidence,
        });
      } catch (error: any) {
        request.log.error(
          { error: error.message, description: trans.description },
          'Error inserting transaction'
        );
      }
    }

    request.log.info({ uploadedCount: results.length }, 'File upload completed successfully');
    return reply.send({ uploaded: results });
  }

  static async getAnalytics(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.transaction.findMany({
      where: { userId },
      orderBy: { transactionDate: 'desc' },
      select: {
        id: true,
        description: true,
        amount: true,
        type: true,
        category: true,
        subCategory: true,
        transactionDate: true,
        status: true,
        account: true,
      },
    });

    const result = data.map(t => ({
      id: t.id,
      description: t.description,
      amount: Number(t.amount),
      type: t.type,
      category: t.category,
      subCategory: t.subCategory,
      transactionDate: t.transactionDate,
      status: t.status,
      account: t.account,
    }));

    return reply.send({ data: result });
  }

  static async stats(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const data = await prisma.transaction.findMany({
      where: {
        userId,
        transactionDate: {
          gte: startOfMonth
        }
      },
      select: { amount: true, type: true, status: true }
    });

    const income = data
      .filter(t => t.type === 'income')
      .reduce((s, t) => s + Number(t.amount), 0);

    const expenses = data
      .filter(t => t.type === 'expense')
      .reduce((s, t) => s + Number(t.amount), 0);

    const dayOfMonth = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dailyBurnRate = expenses / dayOfMonth;
    const projectedExpenses = dailyBurnRate * daysInMonth;

    return reply.send({
      income_cents: Math.round(income * 100),
      expenses_cents: Math.round(expenses * 100),
      balance_cents: Math.round((income - expenses) * 100),
      burn_rate: {
        daily_avg_cents: Math.round(dailyBurnRate * 100),
        projected_month_cents: Math.round(projectedExpenses * 100),
      },
    });
  }

  static async summary(
    request: FastifyRequest<{ Querystring: z.infer<typeof listTransactionsSchema> }>,
    reply: FastifyReply
  ) {
    const { category_id, sub_category, account, status, month, year, search, type } = listTransactionsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };

    const where: any = { userId };

    if (year && month) {
      const startDate = new Date(Date.UTC(year, month - 1, 1));
      const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
      where.billingDate = { gte: startDate, lte: endDate };
    } else if (year) {
      const startDate = new Date(Date.UTC(year, 0, 1));
      const endDate = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
      where.billingDate = { gte: startDate, lte: endDate };
    }

    if (category_id) where.category = category_id;
    if (sub_category) where.subCategory = sub_category;
    if (account) where.account = account;
    if (status) where.status = status;
    if (type) where.type = type;
    if (search) where.description = { contains: search, mode: 'insensitive' };

    const data = await prisma.transaction.findMany({
      where,
      select: { amount: true, type: true, category: true }
    });

    const totalExpenses = data
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + Number(t.amount), 0);

    const totalIncome = data
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + Number(t.amount), 0);

    const balance = totalIncome - totalExpenses;

    const categoryMap = data
      .filter(t => t.type === 'expense')
      .reduce((acc, t) => {
        const cat = t.category || 'Outros';
        acc[cat] = (acc[cat] || 0) + Number(t.amount);
        return acc;
      }, {} as Record<string, number>);

    const categoryBreakdown = Object.entries(categoryMap)
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);

    return reply.send({
      totalExpenses,
      totalIncome,
      balance,
      categoryBreakdown
    });
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof import('./transaction.schema').transactionSchema> }>,
    reply: FastifyReply
  ) {
    const body = request.body;
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.transaction.create({
      data: {
        userId,
        description: body.description,
        amount: body.amount,
        type: body.type,
        category: body.category,
        subCategory: body.subCategory,
        transactionDate: new Date(body.transactionDate),
        billingDate: new Date(body.billingDate ?? body.transactionDate),
        status: body.status as any,
        account: body.account,
      }
    });

    return reply.status(201).send({
      ...data,
      amount: Number(data.amount),
      date: data.transactionDate,
    });
  }

  static async bulk(
    request: FastifyRequest<{ Body: z.infer<typeof import('./transaction.schema').bulkTransactionSchema> }>,
    reply: FastifyReply
  ) {
    const { transactions, importedFileId } = request.body;
    const { sub: userId } = request.user as { sub: string };

    request.log.info({ count: transactions.length, importedFileId, userId }, 'Bulk creating transactions');

    try {
      const data = await prisma.transaction.createMany({
        data: transactions.map(tx => ({
          userId,
          description: tx.description,
          amount: tx.amount,
          type: tx.type,
          category: tx.category,
          subCategory: tx.subCategory,
          transactionDate: new Date(tx.transactionDate),
          billingDate: new Date(tx.billingDate ?? tx.transactionDate),
          status: tx.status as any,
          account: tx.account,
          importedFileId: importedFileId || tx.importedFileId,
        }))
      });

      request.log.info({ createdCount: data.count }, 'Bulk creation successful');
      return reply.status(201).send({ count: data.count });
    } catch (error: any) {
      request.log.error({ error: error.message, stack: error.stack }, 'Error in bulk transaction creation');
      return reply.status(500).send({ message: 'Erro ao salvar transações em lote', error: error.message });
    }
  }

  static async update(
    request: FastifyRequest<{
      Params: { id: string },
      Body: z.infer<typeof import('./transaction.schema').updateTransactionSchema>
    }>,
    reply: FastifyReply
  ) {
    const { id } = request.params;
    const body = request.body;
    const { sub: userId } = request.user as { sub: string };

    const existing = await prisma.transaction.findUnique({ where: { id, userId } });
    if (!existing) return reply.status(404).send({ message: 'Transaction not found' });

    const data = await prisma.transaction.update({
      where: { id },
      data: {
        description: body.description,
        amount: body.amount,
        type: body.type,
        category: body.category,
        subCategory: body.subCategory,
        transactionDate: body.transactionDate ? new Date(body.transactionDate) : undefined,
        billingDate: body.billingDate !== undefined ? new Date(body.billingDate) : undefined,
        status: body.status as any,
        account: body.account,
      }
    });

    return reply.send({
      ...data,
      amount: Number(data.amount),
      date: data.transactionDate,
    });
  }

  static async delete(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    const { id } = request.params;
    const { sub: userId } = request.user as { sub: string };

    const existing = await prisma.transaction.findUnique({ where: { id, userId } });
    if (!existing) return reply.status(404).send({ message: 'Transaction not found' });

    await prisma.transaction.delete({ where: { id } });

    return reply.status(204).send();
  }
}