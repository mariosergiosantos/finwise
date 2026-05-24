import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { 
  listInvestmentsSchema, 
  investmentSchema, 
  updateInvestmentSchema 
} from './investment.schema';
import { idParamSchema } from '../../lib/schemas';

export class InvestmentController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listInvestmentsSchema> }>,
    reply: FastifyReply
  ) {
    const { page, limit, type, status } = listInvestmentsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };

    const skip = (page - 1) * limit;

    const where: any = { userId };
    if (type) where.type = type;
    if (status) where.status = status;

    const [data, count] = await Promise.all([
      prisma.investment.findMany({
        where,
        orderBy: { startDate: 'desc' },
        skip,
        take: limit,
      }),
      prisma.investment.count({ where }),
    ]);

    // Map to snake_case for frontend compatibility if needed
    const result = data.map(i => ({
      ...i,
      start_date: i.startDate,
      end_date: i.endDate,
      current_value: i.currentValue,
      rate_type: i.rateType,
      amount: Number(i.amount),
      currentValue: Number(i.currentValue || i.amount)
    }));

    return reply.send({ data: result, meta: { page, limit, total: count } });
  }

  static async getById(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.investment.findUnique({
      where: { id_userId: undefined, id, userId }
    });

    if (!data) return reply.status(404).send({ message: 'Investment not found' });
    
    return reply.send({
      ...data,
      start_date: data.startDate,
      end_date: data.endDate,
      current_value: data.currentValue,
      rate_type: data.rateType,
      amount: Number(data.amount),
    });
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof investmentSchema> }>,
    reply: FastifyReply
  ) {
    const body = investmentSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.investment.create({
      data: {
        userId,
        name: body.name,
        type: body.type as any,
        institution: body.institution,
        amount: body.amount,
        currentValue: body.current_value ?? body.amount,
        startDate: new Date(body.start_date ?? new Date().toISOString().split('T')[0]),
        endDate: body.end_date ? new Date(body.end_date) : undefined,
        rate: body.rate,
        rateType: body.rate_type as any,
        status: body.status as any,
        description: body.description,
      }
    });

    return reply.status(201).send({
      ...data,
      start_date: data.startDate,
      end_date: data.endDate,
      current_value: data.currentValue,
      rate_type: data.rateType,
      amount: Number(data.amount),
    });
  }

  static async update(
    request: FastifyRequest<{ 
      Params: z.infer<typeof idParamSchema>,
      Body: z.infer<typeof updateInvestmentSchema> 
    }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const body = updateInvestmentSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.investment.updateMany({
      where: { id, userId },
      data: {
        name: body.name,
        type: body.type as any,
        institution: body.institution,
        amount: body.amount,
        currentValue: body.current_value,
        startDate: body.start_date ? new Date(body.start_date) : undefined,
        endDate: body.end_date ? new Date(body.end_date) : undefined,
        rate: body.rate,
        rateType: body.rate_type as any,
        status: body.status as any,
        description: body.description,
      }
    });

    if (data.count === 0) return reply.status(404).send({ message: 'Investment not found' });

    const updated = await prisma.investment.findUnique({ where: { id } });
    return reply.send({
      ...updated,
      start_date: updated?.startDate,
      end_date: updated?.endDate,
      current_value: updated?.currentValue,
      rate_type: updated?.rateType,
      amount: Number(updated?.amount),
    });
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.investment.deleteMany({
      where: { id, userId }
    });

    if (data.count === 0) return reply.status(404).send({ message: 'Investment not found' });

    return reply.status(204).send();
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.investment.findMany({
      where: { userId, status: 'active' },
      select: { amount: true, currentValue: true, type: true, status: true, institution: true }
    });

    const totalInvested = data.reduce((sum: number, inv) => sum + Number(inv.amount || 0), 0);
    const totalCurrentValue = data.reduce((sum: number, inv) => sum + Number(inv.currentValue || inv.amount || 0), 0);
    const totalReturns = totalCurrentValue - totalInvested;
    const returnPercentage = totalInvested > 0 ? (totalReturns / totalInvested) * 100 : 0;

    const byType = data.reduce((acc: Record<string, { invested: number; current: number }>, inv) => {
      if (!acc[inv.type]) acc[inv.type] = { invested: 0, current: 0 };
      acc[inv.type].invested += Number(inv.amount || 0);
      acc[inv.type].current += Number(inv.currentValue || inv.amount || 0);
      return acc;
    }, {});

    const byInstitution = data.reduce((acc: Record<string, { invested: number; current: number }>, inv) => {
      const inst = inv.institution || 'Outros';
      if (!acc[inst]) acc[inst] = { invested: 0, current: 0 };
      acc[inst].invested += Number(inv.amount || 0);
      acc[inst].current += Number(inv.currentValue || inv.amount || 0);
      return acc;
    }, {});

    return reply.send({
      totalInvested: Number(totalInvested.toFixed(2)),
      totalCurrentValue: Number(totalCurrentValue.toFixed(2)),
      totalReturns: Number(totalReturns.toFixed(2)),
      returnPercentage: Number(returnPercentage.toFixed(2)),
      byType,
      byInstitution,
      count: data.length,
    });
  }
}
