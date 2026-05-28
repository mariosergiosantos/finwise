import { TransactionStatus, TransactionType } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { AnalyticsService } from '../analytics/analytics.service';
import { prisma } from '../../lib/prisma';
import { verifyServiceToken } from '../../middlewares/verify-service-token';

export async function internalSyncRoutes(app: FastifyInstance) {
  // ─── Analytics Context (used by ai-service to generate insights) ────────────
  app.get('/analytics-context', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const { userId } = request.query as { userId?: string };
    if (!userId) {
      return reply.status(400).send({ message: 'userId query param is required' });
    }
    const service = new AnalyticsService();
    const context = await service.buildInsightsContext(userId);
    return reply.send(context);
  });

  app.put('/categories/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.category.upsert({
      where: { id },
      update: {
        userId: body.userId,
        name: body.name,
        parentId: body.parentId ?? null,
        ruleType: body.ruleType ?? null,
        transactionType: body.transactionType ?? null,
        icon: body.icon ?? null,
        color: body.color ?? null,
        isSystem: body.isSystem,
      },
      create: {
        id,
        userId: body.userId,
        name: body.name,
        parentId: body.parentId ?? null,
        ruleType: body.ruleType ?? null,
        transactionType: body.transactionType ?? null,
        icon: body.icon ?? null,
        color: body.color ?? null,
        isSystem: body.isSystem,
      },
    });

    return reply.status(204).send();
  });

  app.delete('/categories/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await prisma.category.deleteMany({ where: { id } });
    return reply.status(204).send();
  });

  app.put('/category-visibility/:categoryId', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;

    await prisma.userCategoryVisibility.upsert({
      where: {
        userId_categoryId: {
          userId: body.userId,
          categoryId: body.categoryId,
        },
      },
      update: { hidden: body.hidden },
      create: {
        userId: body.userId,
        categoryId: body.categoryId,
        hidden: body.hidden,
      },
    });

    return reply.status(204).send();
  });

  app.put('/budgets/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.budget.upsert({
      where: { id },
      update: {
        userId: body.userId,
        categoryId: body.categoryId,
        monthlyLimit: body.monthlyLimit,
        month: body.month,
        year: body.year,
      },
      create: {
        id,
        userId: body.userId,
        categoryId: body.categoryId,
        monthlyLimit: body.monthlyLimit,
        month: body.month,
        year: body.year,
      },
    });

    return reply.status(204).send();
  });

  app.delete('/budgets/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await prisma.budget.deleteMany({ where: { id } });
    return reply.status(204).send();
  });

  app.put('/imported-files/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.importedFile.upsert({
      where: { id },
      update: {
        userId: body.userId,
        fileName: body.fileName,
        fileType: body.fileType ?? null,
        bank: body.bank ?? null,
        totalAmount: body.totalAmount,
        transactionsCount: body.transactionsCount ?? 0,
        referenceMonth: body.referenceMonth ?? null,
        referenceYear: body.referenceYear ?? null,
        status: body.status,
      },
      create: {
        id,
        userId: body.userId,
        fileName: body.fileName,
        fileType: body.fileType ?? null,
        bank: body.bank ?? null,
        totalAmount: body.totalAmount,
        transactionsCount: body.transactionsCount ?? 0,
        referenceMonth: body.referenceMonth ?? null,
        referenceYear: body.referenceYear ?? null,
        status: body.status,
        createdAt: new Date(body.createdAt),
      },
    });

    return reply.status(204).send();
  });

  app.delete('/imported-files/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await prisma.importedFile.deleteMany({ where: { id } });
    return reply.status(204).send();
  });

  app.put('/transactions/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.transaction.upsert({
      where: { id },
      update: {
        userId: body.userId,
        description: body.description,
        amount: body.amount,
        type: body.type as TransactionType,
        categoryId: body.categoryId ?? null,
        subCategoryId: body.subCategoryId ?? null,
        transactionDate: new Date(body.transactionDate),
        billingDate: new Date(body.billingDate),
        status: body.status as TransactionStatus,
        account: body.account ?? null,
        importedFileId: body.importedFileId ?? null,
      },
      create: {
        id,
        userId: body.userId,
        description: body.description,
        amount: body.amount,
        type: body.type as TransactionType,
        categoryId: body.categoryId ?? null,
        subCategoryId: body.subCategoryId ?? null,
        transactionDate: new Date(body.transactionDate),
        billingDate: new Date(body.billingDate),
        status: body.status as TransactionStatus,
        account: body.account ?? null,
        importedFileId: body.importedFileId ?? null,
      },
    });

    return reply.status(204).send();
  });

  app.post('/transactions/bulk', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as { transactions: any[] };

    if (body.transactions.length > 0) {
      await prisma.transaction.createMany({
        data: body.transactions.map((transaction) => ({
          id: transaction.id,
          userId: transaction.userId,
          description: transaction.description,
          amount: transaction.amount,
          type: transaction.type as TransactionType,
          categoryId: transaction.categoryId ?? null,
          subCategoryId: transaction.subCategoryId ?? null,
          transactionDate: new Date(transaction.transactionDate),
          billingDate: new Date(transaction.billingDate),
          status: transaction.status as TransactionStatus,
          account: transaction.account ?? null,
          importedFileId: transaction.importedFileId ?? null,
        })),
        skipDuplicates: true,
      });
    }

    return reply.status(204).send();
  });

  app.delete('/transactions/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await prisma.transaction.deleteMany({ where: { id } });
    return reply.status(204).send();
  });
}
