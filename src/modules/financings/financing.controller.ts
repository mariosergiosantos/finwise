import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { 
  listFinancingsSchema, 
  financingSchema, 
  updateFinancingSchema 
} from './financing.schema';
import { idParamSchema } from '../../lib/schemas';

export class FinancingController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listFinancingsSchema> }>,
    reply: FastifyReply
  ) {
    const { page, limit, type, status } = listFinancingsSchema.parse(request.query);
    const { sub: userId } = request.user as { sub: string };

    const skip = (page - 1) * limit;

    const where: any = { userId };
    if (type) where.type = type;
    if (status) where.status = status;

    const [data, count] = await Promise.all([
      prisma.financing.findMany({
        where,
        orderBy: { startDate: 'desc' },
        skip,
        take: limit,
      }),
      prisma.financing.count({ where }),
    ]);

    const result = data.map(f => ({
      ...f,
      start_date: f.startDate,
      end_date: f.endDate,
      total_amount: Number(f.totalAmount),
      outstanding_amount: Number(f.outstandingAmount),
      monthly_payment: Number(f.monthlyPayment),
      interest_rate: f.interestRate ? Number(f.interestRate) : null,
      installments_total: f.installmentsTotal,
      installments_paid: f.installmentsPaid,
    }));

    return reply.send({ data: result, meta: { page, limit, total: count } });
  }

  static async getById(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.financing.findUnique({
      where: { id, userId }
    });

    if (!data) return reply.status(404).send({ message: 'Financing not found' });
    
    return reply.send({
      ...data,
      start_date: data.startDate,
      end_date: data.endDate,
      total_amount: Number(data.totalAmount),
      outstanding_amount: Number(data.outstandingAmount),
      monthly_payment: Number(data.monthlyPayment),
      interest_rate: data.interestRate ? Number(data.interestRate) : null,
      installments_total: data.installmentsTotal,
      installments_paid: data.installmentsPaid,
    });
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof financingSchema> }>,
    reply: FastifyReply
  ) {
    const body = financingSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.financing.create({
      data: {
        userId,
        name: body.name,
        type: body.type as any,
        institution: body.institution,
        totalAmount: body.total_amount,
        outstandingAmount: body.outstanding_amount ?? body.total_amount,
        monthlyPayment: body.monthly_payment,
        interestRate: body.interest_rate,
        installmentsTotal: body.installments_total,
        installmentsPaid: body.installments_paid ?? 0,
        startDate: new Date(body.start_date ?? new Date().toISOString().split('T')[0]),
        endDate: body.end_date ? new Date(body.end_date) : undefined,
        status: body.status as any,
        description: body.description,
      }
    });

    return reply.status(201).send({
      ...data,
      start_date: data.startDate,
      end_date: data.endDate,
      total_amount: Number(data.totalAmount),
      outstanding_amount: Number(data.outstandingAmount),
      monthly_payment: Number(data.monthlyPayment),
      interest_rate: data.interestRate ? Number(data.interestRate) : null,
      installments_total: data.installmentsTotal,
      installments_paid: data.installmentsPaid,
    });
  }

  static async update(
    request: FastifyRequest<{ 
      Params: z.infer<typeof idParamSchema>,
      Body: z.infer<typeof updateFinancingSchema> 
    }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const body = updateFinancingSchema.parse(request.body);
    const { sub: userId } = request.user as { sub: string };

    // Verify financing exists
    const existing = await prisma.financing.findUnique({ where: { id, userId } });
    if (!existing) {
      return reply.status(404).send({ message: 'Financing not found' });
    }

    const updated = await prisma.financing.update({
      where: { id, userId },
      data: {
        name: body.name,
        type: body.type as any,
        institution: body.institution,
        totalAmount: body.total_amount,
        outstandingAmount: body.outstanding_amount ?? undefined,
        monthlyPayment: body.monthly_payment,
        interestRate: body.interest_rate,
        installmentsTotal: body.installments_total,
        installmentsPaid: body.installments_paid,
        startDate: body.start_date ? new Date(body.start_date) : undefined,
        endDate: body.end_date ? new Date(body.end_date) : undefined,
        status: body.status as any,
        description: body.description,
      },
    });
    return reply.send({
      ...updated,
      start_date: updated.startDate,
      end_date: updated.endDate,
      total_amount: Number(updated.totalAmount),
      outstanding_amount: Number(updated.outstandingAmount),
      monthly_payment: Number(updated.monthlyPayment),
      interest_rate: updated.interestRate ? Number(updated.interestRate) : null,
      installments_total: updated.installmentsTotal,
      installments_paid: updated.installmentsPaid,
    });
  }

  static async delete(request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>, reply: FastifyReply) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    // Verify financing exists
    const existing = await prisma.financing.findUnique({ where: { id, userId } });
    if (!existing) {
      return reply.status(404).send({ message: 'Financing not found' });
    }

    const data = await prisma.financing.delete({ where: { id, userId } });
    // Prisma delete returns the deleted record, but we only need status
    return reply.status(204).send();
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const data = await prisma.financing.findMany({
      where: { userId, status: 'active' },
      select: { totalAmount: true, outstandingAmount: true, monthlyPayment: true, type: true, status: true, installmentsTotal: true, installmentsPaid: true }
    });

    const totalDebt = data.reduce((sum: number, fin) => sum + Number(fin.outstandingAmount || 0), 0);
    const totalMonthlyPayment = data.reduce((sum: number, fin) => sum + Number(fin.monthlyPayment || 0), 0);
    const totalOriginalAmount = data.reduce((sum: number, fin) => sum + Number(fin.totalAmount || 0), 0);
    const totalPaid = totalOriginalAmount - totalDebt;
    const totalInstallmentsRemaining = data.reduce((sum: number, fin) => sum + (fin.installmentsTotal - fin.installmentsPaid), 0);

    const byType = data.reduce((acc: Record<string, { total: number; outstanding: number; monthly: number }>, fin) => {
      if (!acc[fin.type]) acc[fin.type] = { total: 0, outstanding: 0, monthly: 0 };
      acc[fin.type].total += Number(fin.totalAmount || 0);
      acc[fin.type].outstanding += Number(fin.outstandingAmount || 0);
      acc[fin.type].monthly += Number(fin.monthlyPayment || 0);
      return acc;
    }, {});

    return reply.send({
      totalDebt: Number(totalDebt.toFixed(2)),
      totalMonthlyPayment: Number(totalMonthlyPayment.toFixed(2)),
      totalOriginalAmount: Number(totalOriginalAmount.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      totalInstallmentsRemaining,
      byType,
      count: data.length,
    });
  }

  static async payInstallment(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId } = request.user as { sub: string };

    const financing = await prisma.financing.findUnique({
      where: { id, userId }
    });

    if (!financing) return reply.status(404).send({ message: 'Financing not found' });

    const newInstallmentsPaid = financing.installmentsPaid + 1;
    const newOutstandingAmount = Math.max(0, Number(financing.outstandingAmount) - Number(financing.monthlyPayment));
    const newStatus = newInstallmentsPaid >= financing.installmentsTotal ? 'paid_off' : financing.status;

    const data = await prisma.financing.update({
      where: { id },
      data: {
        installmentsPaid: newInstallmentsPaid,
        outstandingAmount: newOutstandingAmount,
        status: newStatus as any,
      }
    });

    return reply.send({
      ...data,
      start_date: data.startDate,
      end_date: data.endDate,
      total_amount: Number(data.totalAmount),
      outstanding_amount: Number(data.outstandingAmount),
      monthly_payment: Number(data.monthlyPayment),
      interest_rate: data.interestRate ? Number(data.interestRate) : null,
      installments_total: data.installmentsTotal,
      installments_paid: data.installmentsPaid,
    });
  }
}
