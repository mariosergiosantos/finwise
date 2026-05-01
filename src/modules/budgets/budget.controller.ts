import type { FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../../lib/prisma';
import { upsertBudgetSchema, budgetParamsSchema } from './budget.schema';

export class BudgetController {
  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const budgets = await prisma.budget.findMany({
      where: { userId },
      orderBy: { category: 'asc' },
    });

    const result = budgets.map(b => ({
      ...b,
      monthlyLimit: Number(b.monthlyLimit),
    }));

    return reply.send(result);
  }

  static async upsert(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const { category, monthlyLimit, month, year } = upsertBudgetSchema.parse(request.body);

    const budget = await prisma.budget.upsert({
      where: {
        userId_category: {
          userId,
          category,
        },
      },
      update: {
        monthlyLimit,
        month: month || null,
        year: year || null,
      },
      create: {
        userId,
        category,
        monthlyLimit,
        month: month || null,
        year: year || null,
      },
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
