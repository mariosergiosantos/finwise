import type { FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../../lib/prisma';
import { upsertBudgetSchema, budgetParamsSchema } from './budget.schema';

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
