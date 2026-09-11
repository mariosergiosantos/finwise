import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Prisma, TransactionType, TransactionStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { coreFinanceServiceSyncClient } from '../../lib/core-finance-service-sync.client';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { subscriptionService } from '../billing/billing.service';
import { CategoryService } from '../categories/category.service';
import { FileParser } from '../../lib/file-parser';
import { TransactionAIService, type ExtractedTransaction, type ExistingCategory } from './transactions.ai.service';
import { InvoiceParserService } from '../invoices/invoice.parser.service';
import type { listTransactionsSchema, transactionSchema, updateTransactionSchema } from './transaction.schema';

// ─── Constants ──────────────────────────────────────────────────────────────

const ANALYTICS_TRANSACTION_LIMIT = 500;

// ─── Types ───────────────────────────────────────────────────────────────────

type CategoryInput = {
  categoryId?: string | null;
  subCategoryId?: string | null;
  category?: string | null;
  subCategory?: string | null;
};

export type LimitReachedResult = {
  limitReached: true;
  current: number;
  limit: number;
  featureKey: string;
  remaining?: number;
};

export type ValidationErrorResult = {
  validationError: true;
  message: string;
  index?: number;
};

export type BulkResult = {
  count: number;
};

export type UploadResult = {
  transactionId: string;
  description: string;
  suggestedCategory?: string;
  suggestedSubCategory?: string;
  confidence?: number;
};

export type Log = {
  info: (data: unknown, msg?: string) => void;
  debug: (data: unknown, msg?: string) => void;
  warn: (data: unknown, msg?: string) => void;
  error: (data: unknown, msg?: string) => void;
};

const NOOP_LOG: Log = { info: () => {}, debug: () => {}, warn: () => {}, error: () => {} };

// ─── Service ─────────────────────────────────────────────────────────────────

export class TransactionService {
  private readonly aiService = new TransactionAIService();
  private readonly parserService = new InvoiceParserService();
  private readonly categoryService = new CategoryService();

  // ─── Private helpers ──────────────────────────────────────────────────────

  private _normalizeCategoryName(value?: string | null): string | undefined {
    return value
      ?.trim()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  private _resolveCategoryFields(input: CategoryInput, categories: ExistingCategory[]) {
    const byId = new Map(categories.map(c => [c.id, c]));
    const parentByName = new Map(
      categories
        .filter(c => !c.parent_id)
        .map(c => [this._normalizeCategoryName(c.name), c])
    );
    const subByParentAndName = new Map(
      categories
        .filter(c => c.parent_id)
        .map(c => [`${c.parent_id}:${this._normalizeCategoryName(c.name)}`, c])
    );
    const subByName = new Map(
      categories
        .filter(c => c.parent_id)
        .map(c => [this._normalizeCategoryName(c.name), c])
    );
    const fallbackCategory = parentByName.get(this._normalizeCategoryName('Outros'));
    const fallbackSubCategory = fallbackCategory
      ? subByParentAndName.get(`${fallbackCategory.id}:${this._normalizeCategoryName('Outros/Não Classificado')}`)
      : undefined;

    let categoryId = input.categoryId && byId.has(input.categoryId)
      ? input.categoryId
      : undefined;
    let subCategoryId = input.subCategoryId && byId.has(input.subCategoryId)
      ? input.subCategoryId
      : undefined;

    if (!categoryId) {
      const category = parentByName.get(this._normalizeCategoryName(input.category));
      categoryId = category?.id;
    }

    if (!categoryId) {
      const subCategory = subByName.get(this._normalizeCategoryName(input.subCategory));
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
      const subCategory = subByParentAndName.get(`${categoryId}:${this._normalizeCategoryName(input.subCategory)}`);
      subCategoryId = subCategory?.id;
    }

    return {
      categoryId: categoryId ?? null,
      subCategoryId: subCategoryId ?? null,
    };
  }

  private _hasRequiredCategoryPair(fields: { categoryId: string | null; subCategoryId: string | null }): boolean {
    return Boolean(fields.categoryId && fields.subCategoryId);
  }

  // ─── Public methods ───────────────────────────────────────────────────────

  async list(userId: string, filters: z.infer<typeof listTransactionsSchema>) {
    const { page, limit, category_id, sub_category_id, account, status, month, year, search, type } = filters;
    const skip = (page - 1) * limit;

    const where: Prisma.TransactionWhereInput = { userId };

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

    return { data: result, meta: { page, limit, total: count } };
  }

  async getAnalytics(userId: string) {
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

    return { data: result };
  }

  async stats(userId: string) {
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

    return {
      income_cents: Math.round(income * 100),
      expenses_cents: Math.round(expenses * 100),
      balance_cents: Math.round((income - expenses) * 100),
      burn_rate: {
        daily_avg_cents: Math.round(dailyBurnRate * 100),
        projected_month_cents: Math.round(projectedExpenses * 100),
      },
    };
  }

  async summary(userId: string, filters: z.infer<typeof listTransactionsSchema>) {
    const { category_id, sub_category_id, account, status, month, year, search, type } = filters;

    const where: Prisma.TransactionWhereInput = { userId };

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

    return { totalExpenses, totalIncome, balance, categoryBreakdown };
  }

  async create(userId: string, body: z.infer<typeof transactionSchema>): Promise<any | LimitReachedResult> {
    const txLimit = await subscriptionService.getFeatureLimit(userId, FEATURE_KEYS.TRANSACTIONS_PER_MONTH);
    if (txLimit !== undefined && txLimit !== null) {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);

      const currentCount = await prisma.transaction.count({
        where: { userId, createdAt: { gte: startOfMonth } },
      });

      if (currentCount >= txLimit) {
        return {
          limitReached: true as const,
          current: currentCount,
          limit: txLimit,
          featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
        };
      }
    }

    const categories = await this.categoryService.findAll(userId);
    const categoryFields = this._resolveCategoryFields(body, categories);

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
        status: body.status as TransactionStatus,
        account: body.account,
      },
      include: {
        category: { select: { id: true, name: true } },
        subCategory: { select: { id: true, name: true } },
      },
    });

    await coreFinanceServiceSyncClient.syncTransaction({
      id: data.id,
      userId: data.userId,
      description: data.description,
      amount: Number(data.amount),
      type: data.type,
      categoryId: data.categoryId ?? null,
      subCategoryId: data.subCategoryId ?? null,
      transactionDate: data.transactionDate,
      billingDate: data.billingDate,
      status: data.status,
      account: data.account ?? null,
      importedFileId: data.importedFileId ?? null,
    });

    return {
      ...data,
      amount: Number(data.amount),
      date: data.transactionDate,
    };
  }

  async bulk(
    userId: string,
    transactions: Array<z.infer<typeof import('./transaction.schema').bulkTransactionSchema>['transactions'][number]>,
    importedFileId?: string | null
  ): Promise<BulkResult | LimitReachedResult | ValidationErrorResult> {
    const txLimit = await subscriptionService.getFeatureLimit(userId, FEATURE_KEYS.TRANSACTIONS_PER_MONTH);
    if (txLimit !== undefined && txLimit !== null) {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);

      const currentCount = await prisma.transaction.count({
        where: { userId, createdAt: { gte: startOfMonth } },
      });

      const remaining = txLimit - currentCount;
      if (remaining <= 0) {
        return {
          limitReached: true as const,
          current: currentCount,
          limit: txLimit,
          featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
        };
      }

      if (transactions.length > remaining) {
        return {
          limitReached: true as const,
          current: currentCount,
          limit: txLimit,
          featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
          remaining,
        };
      }
    }

    const categories = await this.categoryService.findAll(userId);

    type TxData = Prisma.TransactionCreateManyInput;

    const validRows: TxData[] = [];
    let validationError: ValidationErrorResult | undefined;

    for (let index = 0; index < transactions.length; index++) {
      const tx = transactions[index];
      const categoryFields = this._resolveCategoryFields(tx, categories);
      if (!this._hasRequiredCategoryPair(categoryFields)) {
        validationError = {
          validationError: true as const,
          message: 'Categoria e subcategoria são obrigatórias para importar transações.',
          index,
        };
        break;
      }
      validRows.push({
        id: randomUUID(),
        userId,
        description: tx.description,
        amount: tx.amount,
        type: tx.type as TransactionType,
        categoryId: categoryFields.categoryId,
        subCategoryId: categoryFields.subCategoryId,
        transactionDate: new Date(tx.transactionDate),
        billingDate: new Date(tx.billingDate ?? tx.transactionDate),
        status: tx.status as TransactionStatus,
        account: tx.account,
        importedFileId: importedFileId || tx.importedFileId,
      });
    }

    if (validationError) return validationError;

    const data = await prisma.transaction.createMany({ data: validRows });
    await coreFinanceServiceSyncClient.bulkSyncTransactions({
      transactions: validRows.map((transaction) => ({
        id: transaction.id!,
        userId: transaction.userId,
        description: transaction.description,
        amount: Number(transaction.amount),
        type: transaction.type,
        categoryId: transaction.categoryId ?? null,
        subCategoryId: transaction.subCategoryId ?? null,
        transactionDate: transaction.transactionDate as Date,
        billingDate: transaction.billingDate as Date,
        status: transaction.status ?? 'confirmed',
        account: transaction.account ?? null,
        importedFileId: transaction.importedFileId ?? null,
      })),
    });
    return { count: data.count };
  }

  async update(
    id: string,
    userId: string,
    body: z.infer<typeof updateTransactionSchema>
  ): Promise<any | { notFound: true }> {
    const existing = await prisma.transaction.findFirst({ where: { id, userId } });
    if (!existing) return { notFound: true as const };

    const shouldUpdateCategory =
      body.categoryId !== undefined ||
      body.subCategoryId !== undefined;
    const categoryFields = shouldUpdateCategory
      ? this._resolveCategoryFields(body, await this.categoryService.findAll(userId))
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
        status: body.status as TransactionStatus,
        account: body.account,
      },
      include: {
        category: { select: { id: true, name: true } },
        subCategory: { select: { id: true, name: true } },
      },
    });

    await coreFinanceServiceSyncClient.syncTransaction({
      id: data.id,
      userId: data.userId,
      description: data.description,
      amount: Number(data.amount),
      type: data.type,
      categoryId: data.categoryId ?? null,
      subCategoryId: data.subCategoryId ?? null,
      transactionDate: data.transactionDate,
      billingDate: data.billingDate,
      status: data.status,
      account: data.account ?? null,
      importedFileId: data.importedFileId ?? null,
    });

    return {
      ...data,
      amount: Number(data.amount),
      date: data.transactionDate,
    };
  }

  async delete(id: string, userId: string): Promise<{ ok: true } | { notFound: true }> {
    const existing = await prisma.transaction.findFirst({ where: { id, userId } });
    if (!existing) return { notFound: true as const };

    await prisma.transaction.delete({ where: { id } });
    await coreFinanceServiceSyncClient.deleteTransaction(id);
    return { ok: true as const };
  }

  async processUpload(
    userId: string,
    buffer: Buffer,
    mimetype: string,
    filename: string,
    log: Log = NOOP_LOG
  ): Promise<{ uploaded: UploadResult[] }> {
    let extractedTransactions: ExtractedTransaction[] = [];

    try {
      const parsed = await this.parserService.parse(buffer, mimetype, filename);
      extractedTransactions = parsed.map(p => ({
        description: p.rawDescription,
        amount: p.rawAmount,
        date: p.date,
      }));
      log.debug({ count: extractedTransactions.length }, 'Transactions extracted via parser');
    } catch (err) {
      log.warn({ error: err instanceof Error ? err.message : String(err) }, 'Parser determinístico falhou, tentando via IA...');
    }

    if (extractedTransactions.length === 0) {
      const text = await FileParser.extractTextFromBuffer(buffer, filename);
      extractedTransactions = await this.aiService.extractTransactionsFromText(text);
      extractedTransactions = extractedTransactions.map(t => ({
        ...t,
        amount: Math.round(t.amount * 100),
      }));
      log.debug({ count: extractedTransactions.length }, 'Transactions extracted via AI');
    }

    const categories = await this.categoryService.findAll(userId);

    const categorized = await this.aiService.categorizeTransactionsBatch(
      extractedTransactions,
      userId,
      null,
      categories
    );

    const importedFile = await prisma.importedFile.create({
      data: {
        userId,
        fileName: filename,
        fileType: mimetype,
        status: 'processing',
        transactionsCount: 0,
        totalAmount: categorized.reduce((sum, t) => sum + Math.abs(t.amount) / 100, 0),
      },
    });

    await coreFinanceServiceSyncClient.syncImportedFile({
      id: importedFile.id,
      userId: importedFile.userId,
      fileName: importedFile.fileName,
      fileType: importedFile.fileType ?? null,
      bank: importedFile.bank ?? null,
      totalAmount: Number(importedFile.totalAmount),
      transactionsCount: importedFile.transactionsCount ?? 0,
      referenceMonth: importedFile.referenceMonth ?? null,
      referenceYear: importedFile.referenceYear ?? null,
      status: importedFile.status,
      createdAt: importedFile.createdAt,
    });

    const results: UploadResult[] = [];

    for (const trans of categorized) {
      try {
        const txDate = new Date(trans.date || new Date().toISOString().split('T')[0]);
        const categoryFields = this._resolveCategoryFields(
          {
            categoryId: trans.categoryId,
            subCategoryId: trans.subCategoryId,
            category: trans.categoryName,
            subCategory: trans.subCategoryName,
          },
          categories
        );
        if (!this._hasRequiredCategoryPair(categoryFields)) {
          throw new Error('Categoria e subcategoria são obrigatórias na importação.');
        }
        const trx = await prisma.transaction.create({
          data: {
            userId,
            amount: Math.abs(trans.amount) / 100,
            type: trans.type as TransactionType,
            transactionDate: txDate,
            billingDate: txDate,
            description: trans.description,
            status: 'confirmed',
            categoryId: categoryFields.categoryId,
            subCategoryId: categoryFields.subCategoryId,
            importedFileId: importedFile.id,
          },
        });

        await coreFinanceServiceSyncClient.syncTransaction({
          id: trx.id,
          userId: trx.userId,
          description: trx.description,
          amount: Number(trx.amount),
          type: trx.type,
          categoryId: trx.categoryId ?? null,
          subCategoryId: trx.subCategoryId ?? null,
          transactionDate: trx.transactionDate,
          billingDate: trx.billingDate,
          status: trx.status,
          account: trx.account ?? null,
          importedFileId: trx.importedFileId ?? null,
        });

        results.push({
          transactionId: trx.id,
          description: trans.description,
          suggestedCategory: trans.categoryName,
          suggestedSubCategory: trans.subCategoryName,
          confidence: trans.confidence,
        });
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        log.error({ error: msg, description: trans.description }, 'Error inserting transaction');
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

    await coreFinanceServiceSyncClient.syncImportedFile({
      id: importedFile.id,
      userId: importedFile.userId,
      fileName: importedFile.fileName,
      fileType: importedFile.fileType ?? null,
      bank: importedFile.bank ?? null,
      totalAmount: Number(importedFile.totalAmount),
      transactionsCount: results.length,
      referenceMonth: importedFile.referenceMonth ?? null,
      referenceYear: importedFile.referenceYear ?? null,
      status: finalStatus,
      createdAt: importedFile.createdAt,
    });

    return { uploaded: results };
  }
}

export const transactionService = new TransactionService();
