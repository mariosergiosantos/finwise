import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { wealthServiceSyncClient } from '../../lib/wealth-service-sync.client';
import { investmentSchema, updateInvestmentSchema, listInvestmentsSchema } from './investment.schema';

export type InvestmentCreateDto = z.infer<typeof investmentSchema>;
export type InvestmentUpdateDto = z.infer<typeof updateInvestmentSchema>;
export type ListInvestmentsFilters = z.infer<typeof listInvestmentsSchema>;

export interface MappedInvestment {
  id: string;
  userId: string;
  name: string;
  type: string;
  institution: string | null;
  amount: number;
  currentValue: number;
  current_value: number | null;
  startDate: Date;
  start_date: Date;
  endDate: Date | null;
  end_date: Date | null;
  rate: number | null;
  rateType: string | null;
  rate_type: string | null;
  status: string;
  description: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface InvestmentSummary {
  totalInvested: number;
  totalCurrentValue: number;
  totalReturns: number;
  returnPercentage: number;
  byType: Record<string, { invested: number; current: number }>;
  byInstitution: Record<string, { invested: number; current: number }>;
  count: number;
}

function mapInvestment(i: any): MappedInvestment {
  return {
    ...i,
    start_date: i.startDate,
    end_date: i.endDate,
    current_value: i.currentValue,
    rate_type: i.rateType,
    amount: Number(i.amount),
    currentValue: Number(i.currentValue ?? i.amount),
  };
}

export class InvestmentService {
  async list(
    userId: string,
    filters: { page: number; limit: number; type?: string; status?: string },
  ): Promise<{ data: MappedInvestment[]; meta: { page: number; limit: number; total: number } }> {
    const { page, limit, type, status } = filters;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { userId };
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

    return {
      data: data.map(mapInvestment),
      meta: { page, limit, total: count },
    };
  }

  async getById(id: string, userId: string): Promise<MappedInvestment | null> {
    const data = await prisma.investment.findFirst({
      where: { id, userId },
    });

    if (!data) return null;
    return mapInvestment(data);
  }

  async create(userId: string, body: InvestmentCreateDto): Promise<MappedInvestment> {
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
      },
    });

    await wealthServiceSyncClient.syncInvestment({
      id: data.id,
      userId: data.userId,
      name: data.name,
      type: data.type,
      institution: data.institution ?? null,
      amount: Number(data.amount),
      currentValue: Number(data.currentValue ?? data.amount),
      startDate: data.startDate,
      endDate: data.endDate ?? null,
      rate: data.rate == null ? null : Number(data.rate),
      rateType: data.rateType ?? null,
      status: data.status,
      description: data.description ?? null,
    });

    return mapInvestment(data);
  }

  async update(
    id: string,
    userId: string,
    body: InvestmentUpdateDto,
  ): Promise<MappedInvestment | { notFound: true }> {
    const result = await prisma.investment.updateMany({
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
      },
    });

    if (result.count === 0) return { notFound: true };

    const updated = await prisma.investment.findFirst({ where: { id, userId } });
    if (!updated) return { notFound: true }; // race condition safety

    await wealthServiceSyncClient.syncInvestment({
      id: updated.id,
      userId: updated.userId,
      name: updated.name,
      type: updated.type,
      institution: updated.institution ?? null,
      amount: Number(updated.amount),
      currentValue: Number(updated.currentValue ?? updated.amount),
      startDate: updated.startDate,
      endDate: updated.endDate ?? null,
      rate: updated.rate == null ? null : Number(updated.rate),
      rateType: updated.rateType ?? null,
      status: updated.status,
      description: updated.description ?? null,
    });

    return mapInvestment(updated);
  }

  async delete(id: string, userId: string): Promise<{ ok: true } | { notFound: true }> {
    const result = await prisma.investment.deleteMany({
      where: { id, userId },
    });

    if (result.count === 0) return { notFound: true };
    await wealthServiceSyncClient.deleteInvestment(id);
    return { ok: true };
  }

  async summary(userId: string): Promise<InvestmentSummary> {
    const data = await prisma.investment.findMany({
      where: { userId, status: 'active' },
      select: { amount: true, currentValue: true, type: true, status: true, institution: true },
    });

    const totalInvested = data.reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
    const totalCurrentValue = data.reduce(
      (sum, inv) => sum + Number(inv.currentValue || inv.amount || 0),
      0,
    );
    const totalReturns = totalCurrentValue - totalInvested;
    const returnPercentage = totalInvested > 0 ? (totalReturns / totalInvested) * 100 : 0;

    const byType = data.reduce(
      (acc: Record<string, { invested: number; current: number }>, inv) => {
        if (!acc[inv.type]) acc[inv.type] = { invested: 0, current: 0 };
        acc[inv.type].invested += Number(inv.amount || 0);
        acc[inv.type].current += Number(inv.currentValue || inv.amount || 0);
        return acc;
      },
      {},
    );

    const byInstitution = data.reduce(
      (acc: Record<string, { invested: number; current: number }>, inv) => {
        const inst = inv.institution || 'Outros';
        if (!acc[inst]) acc[inst] = { invested: 0, current: 0 };
        acc[inst].invested += Number(inv.amount || 0);
        acc[inst].current += Number(inv.currentValue || inv.amount || 0);
        return acc;
      },
      {},
    );

    return {
      totalInvested: Number(totalInvested.toFixed(2)),
      totalCurrentValue: Number(totalCurrentValue.toFixed(2)),
      totalReturns: Number(totalReturns.toFixed(2)),
      returnPercentage: Number(returnPercentage.toFixed(2)),
      byType,
      byInstitution,
      count: data.length,
    };
  }
}

export const investmentService = new InvestmentService();
