import type { FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../../lib/prisma';
import { upsertBudgetSchema, budgetParamsSchema } from './budget.schema';
import { subscriptionService } from '../subscriptions/subscription.service';
import { FEATURE_KEYS } from '../../lib/feature-keys';

export class BudgetController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const budgets = await prisma.budget.findMany({
      where: { userId },
      orderBy: { category: { name: 'asc' } },
      include: { category: true },
    });

    const result = budgets.map(b => ({
      ...b,
      monthlyLimit: Number(b.monthlyLimit),
    }));

    return reply.send(result);
  }

  static async upsert(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { categoryId, monthlyLimit, month, year } = upsertBudgetSchema.parse(request.body);
    const now = new Date();
    const budgetMonth = month ?? now.getMonth() + 1;
    const budgetYear = year ?? now.getFullYear();

    // Verificar se é criação (novo budget) ou update (já existe)
    const existing = await prisma.budget.findUnique({
      where: { userId_categoryId_month_year: { userId, categoryId, month: budgetMonth, year: budgetYear } },
    });

    if (!existing) {
      // Verificar limite de orçamentos ativos do plano
      const budgetLimit = await subscriptionService.getFeatureLimit(userId, FEATURE_KEYS.BUDGETS_ACTIVE);
      if (budgetLimit !== undefined && budgetLimit !== null) {
        const currentCount = await prisma.budget.count({ where: { userId } });

        if (currentCount >= budgetLimit) {
          return reply.status(402).send({
            message: `Limite de ${budgetLimit} orçamentos ativos atingido no plano atual.`,
            featureKey: FEATURE_KEYS.BUDGETS_ACTIVE,
            current: currentCount,
            limit: budgetLimit,
            upgradeHint: 'Faça upgrade para o plano Pro em GET /plans.',
          });
        }
      }
    }

    const budget = await prisma.budget.upsert({
      where: {
        userId_categoryId_month_year: {
          userId,
          categoryId,
          month: budgetMonth,
          year: budgetYear,
        },
      },
      update: {
        monthlyLimit,
      },
      create: {
        userId,
        categoryId,
        monthlyLimit,
        month: budgetMonth,
        year: budgetYear,
      },
      include: { category: true },
    });

    return reply.send({
      ...budget,
      monthlyLimit: Number(budget.monthlyLimit),
    });
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = budgetParamsSchema.parse(request.params);

    await prisma.budget.delete({
      where: {
        id,
        userId,
      },
    });

    return reply.status(204).send();
  }
}
