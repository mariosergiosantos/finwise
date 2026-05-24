import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { bulkTransactionSchema, listTransactionsSchema, transactionSchema, updateTransactionSchema } from './transaction.schema';
import { TransactionAIService, ExtractedTransaction, ExistingCategory } from './transactions.ai.service';
import { InvoiceParserService } from '../invoices/invoice.parser.service';
import { FileParser } from '../../lib/file-parser';
import { CategoryService } from '../categories/category.service';
import { subscriptionService } from '../subscriptions/subscription.service';
import { FEATURE_KEYS } from '../../lib/feature-keys';

const ANALYTICS_TRANSACTION_LIMIT = 500;

let aiService: TransactionAIService | null = null;
let parserService: InvoiceParserService | null = null;
let categoryService: CategoryService | null = null;

function getAIService() {
  if (!aiService) aiService = new TransactionAIService();
  return aiService;
}

function getParserService() {
  if (!parserService) parserService = new InvoiceParserService();
  return parserService;
}

function getCategoryService() {
  if (!categoryService) categoryService = new CategoryService();
  return categoryService;
}

type CategoryInput = {
  categoryId?: string | null;
  subCategoryId?: string | null;
  category?: string | null;
  subCategory?: string | null;
};

function normalizeCategoryName(value?: string | null) {
  return value
    ?.trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function resolveCategoryFields(input: CategoryInput, categories: ExistingCategory[]) {
  const byId = new Map(categories.map(c => [c.id, c]));
  const parentByName = new Map(
    categories
      .filter(c => !c.parent_id)
      .map(c => [normalizeCategoryName(c.name), c])
  );
  const subByParentAndName = new Map(
    categories
      .filter(c => c.parent_id)
      .map(c => [`${c.parent_id}:${normalizeCategoryName(c.name)}`, c])
  );
  const subByName = new Map(
    categories
      .filter(c => c.parent_id)
      .map(c => [normalizeCategoryName(c.name), c])
  );
  const fallbackCategory = parentByName.get(normalizeCategoryName('Outros'));
  const fallbackSubCategory = fallbackCategory
    ? subByParentAndName.get(`${fallbackCategory.id}:${normalizeCategoryName('Outros/Não Classificado')}`)
    : undefined;

  let categoryId = input.categoryId && byId.has(input.categoryId)
    ? input.categoryId
    : undefined;
  let subCategoryId = input.subCategoryId && byId.has(input.subCategoryId)
    ? input.subCategoryId
    : undefined;

  if (!categoryId) {
    const category = parentByName.get(normalizeCategoryName(input.category));
    categoryId = category?.id;
  }

  if (!categoryId) {
    const subCategory = subByName.get(normalizeCategoryName(input.subCategory));
    categoryId = subCategory?.parent_id ?? undefined;
    subCategoryId = subCategory?.id ?? subCategoryId;
  }

  if (!categoryId && input.category !== undefined) {
    categoryId = fallbackCategory?.id;
    subCategoryId = fallbackSubCategory?.id;
  }

  if (subCategoryId) {
    const subCategory = byId.get(subCategoryId);
    if (!subCategory?.parent_id || (categoryId && subCategory.parent_id !== categoryId)) {
      subCategoryId = undefined;
    }
  }

  if (!subCategoryId && categoryId) {
    const subCategory = subByParentAndName.get(`${categoryId}:${normalizeCategoryName(input.subCategory)}`);
    subCategoryId = subCategory?.id;
  }

  return {
    categoryId: categoryId ?? null,
    subCategoryId: subCategoryId ?? null,
  };
}

function hasRequiredCategoryPair(fields: { categoryId: string | null; subCategoryId: string | null }) {
  return Boolean(fields.categoryId && fields.subCategoryId);
}

export class TransactionController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listTransactionsSchema> }>,
    reply: FastifyReply
  ) {
    const { page, limit, category_id, sub_category_id, account, status, month, year, search, type } = listTransactionsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };

    const skip = (page - 1) * limit;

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

    if (category_id) where.categoryId = category_id;
    if (sub_category_id) where.subCategoryId = sub_category_id;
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
        include: {
          category: { select: { id: true, name: true } },
          subCategory: { select: { id: true, name: true } },
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    const result = data.map(t => ({
      ...t,
      date: t.transactionDate,
      amount: Number(t.amount),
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
        amount: p.rawAmount,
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
        amount: Math.round(t.amount * 100),
      }));
      request.log.debug({ count: extractedTransactions.length }, 'Transactions extracted via AI');
    }

    const categories = await getCategoryService().findAll(userId);

    const categorized = await getAIService().categorizeTransactionsBatch(
      extractedTransactions,
      userId,
      null as any,
      categories
    );

    const importedFile = await prisma.importedFile.create({
      data: {
        userId,
        fileName: file.filename,
        fileType: file.mimetype,
        status: 'processing',
        transactionsCount: 0,
        totalAmount: categorized.reduce((sum, t) => sum + Math.abs(t.amount) / 100, 0),
      },
    });

    const results = [];

    for (const trans of categorized) {
      try {
        const txDate = new Date(trans.date || new Date().toISOString().split('T')[0]);
        const categoryFields = resolveCategoryFields(
          {
            categoryId: trans.categoryId,
            subCategoryId: trans.subCategoryId,
            category: trans.categoryName,
            subCategory: trans.subCategoryName,
          },
          categories
        );
        if (!hasRequiredCategoryPair(categoryFields)) {
          throw new Error('Categoria e subcategoria são obrigatórias na importação.');
        }
        const trx = await prisma.transaction.create({
          data: {
            userId,
            amount: Math.abs(trans.amount) / 100,
            type: trans.type as any,
            transactionDate: txDate,
            billingDate: txDate,
            description: trans.description,
            status: 'confirmed',
            categoryId: categoryFields.categoryId,
            subCategoryId: categoryFields.subCategoryId,
            importedFileId: importedFile.id,
          },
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

    const finalStatus =
      results.length === categorized.length ? 'completed' :
      results.length > 0 ? 'partial' :
      'failed';

    await prisma.importedFile.update({
      where: { id: importedFile.id },
      data: {
        status: finalStatus,
        transactionsCount: results.length,
      },
    });

    request.log.info({ uploadedCount: results.length }, 'File upload completed successfully');
    return reply.send({ uploaded: results });
  }

  static async getAnalytics(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.transaction.findMany({
      where: { userId },
      orderBy: { transactionDate: 'desc' },
      take: ANALYTICS_TRANSACTION_LIMIT,
      include: {
        category: { select: { id: true, name: true } },
        subCategory: { select: { id: true, name: true } },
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
      where: { userId, transactionDate: { gte: startOfMonth } },
      select: { amount: true, type: true, status: true },
    });

    const income = data.filter(t => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const expenses = data.filter(t => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);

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
    const { category_id, sub_category_id, account, status, month, year, search, type } = listTransactionsSchema.parse(request.query);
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

    if (category_id) where.categoryId = category_id;
    if (sub_category_id) where.subCategoryId = sub_category_id;
    if (account) where.account = account;
    if (status) where.status = status;
    if (type) where.type = type;
    if (search) where.description = { contains: search, mode: 'insensitive' };

    const data = await prisma.transaction.findMany({
      where,
      select: {
        amount: true,
        type: true,
        category: { select: { name: true } },
      },
    });

    const totalExpenses = data.filter(t => t.type === 'expense').reduce((sum, t) => sum + Number(t.amount), 0);
    const totalIncome = data.filter(t => t.type === 'income').reduce((sum, t) => sum + Number(t.amount), 0);
    const balance = totalIncome - totalExpenses;

    const categoryMap = data
      .filter(t => t.type === 'expense')
      .reduce((acc, t) => {
        const cat = t.category?.name ?? 'Outros';
        acc[cat] = (acc[cat] || 0) + Number(t.amount);
        return acc;
      }, {} as Record<string, number>);

    const categoryBreakdown = Object.entries(categoryMap)
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);

    return reply.send({ totalExpenses, totalIncome, balance, categoryBreakdown });
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof transactionSchema> }>,
    reply: FastifyReply
  ) {
    const body = request.body;
    const { sub: userId } = request.user as { sub: string };

    // Verificar limite de transações do plano
    const txLimit = await subscriptionService.getFeatureLimit(userId, FEATURE_KEYS.TRANSACTIONS_PER_MONTH);
    if (txLimit !== undefined && txLimit !== null) {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);

      const currentCount = await prisma.transaction.count({
        where: { userId, createdAt: { gte: startOfMonth } },
      });

      if (currentCount >= txLimit) {
        return reply.status(402).send({
          message: `Limite de ${txLimit} transações por mês atingido no plano atual.`,
          featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
          current: currentCount,
          limit: txLimit,
          upgradeHint: 'Faça upgrade para o plano Pro em GET /plans.',
        });
      }
    }

    const categories = await getCategoryService().findAll(userId);
    const categoryFields = resolveCategoryFields(body, categories);

    const data = await prisma.transaction.create({
      data: {
        userId,
        description: body.description,
        amount: body.amount,
        type: body.type,
        categoryId: categoryFields.categoryId,
        subCategoryId: categoryFields.subCategoryId,
        transactionDate: new Date(body.transactionDate),
        billingDate: new Date(body.billingDate ?? body.transactionDate),
        status: body.status as any,
        account: body.account,
      },
      include: {
        category: { select: { id: true, name: true } },
        subCategory: { select: { id: true, name: true } },
      },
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
    const { sub: userId } = request.user as { sub: string };
    const parsedBody = bulkTransactionSchema.safeParse(request.body);

    if (!parsedBody.success) {
      return reply.status(400).send({
        message: 'Categoria e subcategoria são obrigatórias para importar transações.',
      });
    }

    const { transactions, importedFileId } = parsedBody.data;

    // Verificar limite de transações do plano (bulk)
    const txLimitBulk = await subscriptionService.getFeatureLimit(userId, FEATURE_KEYS.TRANSACTIONS_PER_MONTH);
    if (txLimitBulk !== undefined && txLimitBulk !== null) {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);

      const currentCount = await prisma.transaction.count({
        where: { userId, createdAt: { gte: startOfMonth } },
      });

      const remaining = txLimitBulk - currentCount;
      if (remaining <= 0) {
        return reply.status(402).send({
          message: `Limite de ${txLimitBulk} transações por mês atingido no plano atual.`,
          featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
          current: currentCount,
          limit: txLimitBulk,
          upgradeHint: 'Faça upgrade para o plano Pro em GET /plans.',
        });
      }

      if (transactions.length > remaining) {
        return reply.status(402).send({
          message: `Esta operação adicionaria ${transactions.length} transações, mas restam apenas ${remaining} no limite do mês.`,
          featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
          current: currentCount,
          limit: txLimitBulk,
          remaining,
        });
      }
    }

    request.log.info({ count: transactions.length, importedFileId, userId }, 'Bulk creating transactions');

    try {
      const categories = await getCategoryService().findAll(userId);
      const dataToCreate = transactions.map((tx, index) => {
        const categoryFields = resolveCategoryFields(tx, categories);
        if (!hasRequiredCategoryPair(categoryFields)) {
          throw Object.assign(
            new Error('Categoria e subcategoria são obrigatórias para importar transações.'),
            { statusCode: 400, index }
          );
        }

        return {
          userId,
          description: tx.description,
          amount: tx.amount,
          type: tx.type,
          categoryId: categoryFields.categoryId,
          subCategoryId: categoryFields.subCategoryId,
          transactionDate: new Date(tx.transactionDate),
          billingDate: new Date(tx.billingDate ?? tx.transactionDate),
          status: tx.status as any,
          account: tx.account,
          importedFileId: importedFileId || tx.importedFileId,
        };
      });

      const data = await prisma.transaction.createMany({
        data: dataToCreate,
      });

      request.log.info({ createdCount: data.count }, 'Bulk creation successful');
      return reply.status(201).send({ count: data.count });
    } catch (error: any) {
      if (error.statusCode === 400) {
        return reply.status(400).send({
          message: error.message,
          index: error.index,
        });
      }
      request.log.error({ error: error.message, stack: error.stack }, 'Error in bulk transaction creation');
      return reply.status(500).send({ message: 'Erro ao salvar transações em lote' });
    }
  }

  static async update(
    request: FastifyRequest<{
      Params: { id: string };
      Body: z.infer<typeof updateTransactionSchema>;
    }>,
    reply: FastifyReply
  ) {
    const { id } = request.params;
    const body = request.body;
    const { sub: userId } = request.user as { sub: string };

    const existing = await prisma.transaction.findUnique({ where: { id, userId } });
    if (!existing) return reply.status(404).send({ message: 'Transaction not found' });

    const shouldUpdateCategory =
      body.categoryId !== undefined ||
      body.subCategoryId !== undefined;
    const categoryFields = shouldUpdateCategory
      ? resolveCategoryFields(body, await getCategoryService().findAll(userId))
      : undefined;

    const data = await prisma.transaction.update({
      where: { id },
      data: {
        description: body.description,
        amount: body.amount,
        type: body.type,
        categoryId: categoryFields?.categoryId,
        subCategoryId: categoryFields?.subCategoryId,
        transactionDate: body.transactionDate ? new Date(body.transactionDate) : undefined,
        billingDate: body.billingDate !== undefined ? new Date(body.billingDate) : undefined,
        status: body.status as any,
        account: body.account,
      },
      include: {
        category: { select: { id: true, name: true } },
        subCategory: { select: { id: true, name: true } },
      },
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
