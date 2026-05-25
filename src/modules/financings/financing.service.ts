import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { wealthServiceSyncClient } from '../../lib/wealth-service-sync.client';
import { financingSchema, updateFinancingSchema, listFinancingsSchema } from './financing.schema';

export type FinancingCreateDto = z.infer<typeof financingSchema>;
export type FinancingUpdateDto = z.infer<typeof updateFinancingSchema>;
export type ListFinancingsFilters = z.infer<typeof listFinancingsSchema>;

export interface MappedFinancing {
  id: string;
  userId: string;
  name: string;
  type: string;
  institution: string | null;
  totalAmount: number;
  outstandingAmount: number;
  monthlyPayment: number;
  interestRate: number | null;
  installmentsTotal: number;
  installmentsPaid: number;
  startDate: Date;
  endDate: Date | null;
  status: string;
  description: string | null;
  createdAt?: Date;
  updatedAt?: Date;
  // snake_case aliases
  start_date: Date;
  end_date: Date | null;
  total_amount: number;
  outstanding_amount: number;
  monthly_payment: number;
  interest_rate: number | null;
  installments_total: number;
  installments_paid: number;
}

export interface FinancingSummary {
  totalDebt: number;
  totalMonthlyPayment: number;
  totalOriginalAmount: number;
  totalPaid: number;
  totalInstallmentsRemaining: number;
  byType: Record<string, { total: number; outstanding: number; monthly: number }>;
  count: number;
}

function mapFinancing(f: any): MappedFinancing {
  return {
    id: f.id,
    userId: f.userId,
    name: f.name,
    type: f.type,
    institution: f.institution ?? null,
    totalAmount: Number(f.totalAmount),
    outstandingAmount: Number(f.outstandingAmount),
    monthlyPayment: Number(f.monthlyPayment),
    interestRate: f.interestRate ? Number(f.interestRate) : null,
    installmentsTotal: f.installmentsTotal,
    installmentsPaid: f.installmentsPaid,
    startDate: f.startDate,
    endDate: f.endDate ?? null,
    status: f.status,
    description: f.description ?? null,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
    // snake_case aliases
    start_date: f.startDate,
    end_date: f.endDate ?? null,
    total_amount: Number(f.totalAmount),
    outstanding_amount: Number(f.outstandingAmount),
    monthly_payment: Number(f.monthlyPayment),
    interest_rate: f.interestRate ? Number(f.interestRate) : null,
    installments_total: f.installmentsTotal,
    installments_paid: f.installmentsPaid,
  };
}

export class FinancingService {
  async list(
    userId: string,
    filters: { page: number; limit: number; type?: string; status?: string },
  ): Promise<{ data: MappedFinancing[]; meta: { page: number; limit: number; total: number } }> {
    const { page, limit, type, status } = filters;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { userId };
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

    return {
      data: data.map(mapFinancing),
      meta: { page, limit, total: count },
    };
  }

  async getById(id: string, userId: string): Promise<MappedFinancing | null> {
    const data = await prisma.financing.findFirst({
      where: { id, userId },
    });

    if (!data) return null;
    return mapFinancing(data);
  }

  async create(userId: string, body: FinancingCreateDto): Promise<MappedFinancing> {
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
      },
    });

    await wealthServiceSyncClient.syncFinancing({
      id: data.id,
      userId: data.userId,
      name: data.name,
      type: data.type,
      institution: data.institution ?? null,
      totalAmount: Number(data.totalAmount),
      outstandingAmount: Number(data.outstandingAmount),
      monthlyPayment: Number(data.monthlyPayment),
      interestRate: data.interestRate == null ? null : Number(data.interestRate),
      installmentsTotal: data.installmentsTotal,
      installmentsPaid: data.installmentsPaid,
      startDate: data.startDate,
      endDate: data.endDate ?? null,
      status: data.status,
      description: data.description ?? null,
    });

    return mapFinancing(data);
  }

  async update(
    id: string,
    userId: string,
    body: FinancingUpdateDto,
  ): Promise<MappedFinancing | { notFound: true }> {
    const existing = await prisma.financing.findFirst({ where: { id, userId } });
    if (!existing) return { notFound: true };

    const updated = await prisma.financing.update({
      where: { id },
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

    await wealthServiceSyncClient.syncFinancing({
      id: updated.id,
      userId: updated.userId,
      name: updated.name,
      type: updated.type,
      institution: updated.institution ?? null,
      totalAmount: Number(updated.totalAmount),
      outstandingAmount: Number(updated.outstandingAmount),
      monthlyPayment: Number(updated.monthlyPayment),
      interestRate: updated.interestRate == null ? null : Number(updated.interestRate),
      installmentsTotal: updated.installmentsTotal,
      installmentsPaid: updated.installmentsPaid,
      startDate: updated.startDate,
      endDate: updated.endDate ?? null,
      status: updated.status,
      description: updated.description ?? null,
    });

    return mapFinancing(updated);
  }

  async delete(id: string, userId: string): Promise<{ ok: true } | { notFound: true }> {
    const existing = await prisma.financing.findFirst({ where: { id, userId } });
    if (!existing) return { notFound: true };

    await prisma.financing.delete({ where: { id } });
    await wealthServiceSyncClient.deleteFinancing(id);
    return { ok: true };
  }

  async summary(userId: string): Promise<FinancingSummary> {
    const data = await prisma.financing.findMany({
      where: { userId, status: 'active' },
      select: {
        totalAmount: true,
        outstandingAmount: true,
        monthlyPayment: true,
        type: true,
        status: true,
        installmentsTotal: true,
        installmentsPaid: true,
      },
    });

    const totalDebt = data.reduce((sum, fin) => sum + Number(fin.outstandingAmount || 0), 0);
    const totalMonthlyPayment = data.reduce((sum, fin) => sum + Number(fin.monthlyPayment || 0), 0);
    const totalOriginalAmount = data.reduce((sum, fin) => sum + Number(fin.totalAmount || 0), 0);
    const totalPaid = totalOriginalAmount - totalDebt;
    const totalInstallmentsRemaining = data.reduce(
      (sum, fin) => sum + (fin.installmentsTotal - fin.installmentsPaid),
      0,
    );

    const byType = data.reduce(
      (acc: Record<string, { total: number; outstanding: number; monthly: number }>, fin) => {
        if (!acc[fin.type]) acc[fin.type] = { total: 0, outstanding: 0, monthly: 0 };
        acc[fin.type].total += Number(fin.totalAmount || 0);
        acc[fin.type].outstanding += Number(fin.outstandingAmount || 0);
        acc[fin.type].monthly += Number(fin.monthlyPayment || 0);
        return acc;
      },
      {},
    );

    return {
      totalDebt: Number(totalDebt.toFixed(2)),
      totalMonthlyPayment: Number(totalMonthlyPayment.toFixed(2)),
      totalOriginalAmount: Number(totalOriginalAmount.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      totalInstallmentsRemaining,
      byType,
      count: data.length,
    };
  }

  async payInstallment(id: string, userId: string): Promise<MappedFinancing | { notFound: true }> {
    const financing = await prisma.financing.findFirst({ where: { id, userId } });
    if (!financing) return { notFound: true };

    if (financing.status !== 'active') {
      return { notFound: true };
    }

    const newInstallmentsPaid = financing.installmentsPaid + 1;
    const newOutstandingAmount = Math.max(
      0,
      Number(financing.outstandingAmount) - Number(financing.monthlyPayment),
    );
    const newStatus =
      newInstallmentsPaid >= financing.installmentsTotal ? 'paid_off' : financing.status;

    const updated = await prisma.financing.update({
      where: { id },
      data: {
        installmentsPaid: newInstallmentsPaid,
        outstandingAmount: newOutstandingAmount,
        status: newStatus as any,
      },
    });

    await wealthServiceSyncClient.syncFinancing({
      id: updated.id,
      userId: updated.userId,
      name: updated.name,
      type: updated.type,
      institution: updated.institution ?? null,
      totalAmount: Number(updated.totalAmount),
      outstandingAmount: Number(updated.outstandingAmount),
      monthlyPayment: Number(updated.monthlyPayment),
      interestRate: updated.interestRate == null ? null : Number(updated.interestRate),
      installmentsTotal: updated.installmentsTotal,
      installmentsPaid: updated.installmentsPaid,
      startDate: updated.startDate,
      endDate: updated.endDate ?? null,
      status: updated.status,
      description: updated.description ?? null,
    });

    return mapFinancing(updated);
  }
}

export const financingService = new FinancingService();
