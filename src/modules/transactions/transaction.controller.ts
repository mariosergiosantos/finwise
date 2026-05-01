import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { listTransactionsSchema } from './transaction.schema';
import { TransactionAIService, ExtractedTransaction } from './transactions.ai.service';
import { InvoiceParserService } from '../invoices/invoice.parser.service';
import { FileParser } from '../../lib/file-parser';
import { DEFAULT_CATEGORIES } from './categories';
import { Prisma } from '@prisma/client';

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
    const { page, limit, category_id, status } = listTransactionsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };

    const skip = (page - 1) * limit;

    const where: any = { userId };
    
    // Na estrutura antiga category_id filtrava por category, vamos suportar isso caso precise
    if (category_id) {
      where.category = category_id;
    }
    if (status) {
      where.status = status;
    }

    const [data, count] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { transactionDate: 'desc' },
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

    const results = [];

    for (const trans of categorized) {
      try {
        const trx = await prisma.transaction.create({
          data: {
            userId,
            amount: Math.abs(trans.amount) / 100, // Reais
            type: trans.type as any,
            transactionDate: new Date(trans.date || new Date().toISOString().split('T')[0]),
            description: trans.description,
            status: 'confirmed',
            category: trans.categoryName,
            subCategory: trans.subCategoryName,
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
        status: body.status as any,
      }
    });

    return reply.status(201).send({
      ...data,
      amount: Number(data.amount),
      date: data.transactionDate,
    });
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
        status: body.status as any,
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