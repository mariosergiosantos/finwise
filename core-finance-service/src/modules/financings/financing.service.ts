import { z } from 'zod';
import { assertInstitutionOwnedBy } from '../../lib/account-ownership';
import { asScope, ownedScopeWhere, type DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import {
  financingSchema,
  listFinancingsSchema,
  updateFinancingBalanceSchema,
  updateFinancingSchema,
} from './financing.schema';

export type FinancingCreateDto = z.input<typeof financingSchema>;
export type FinancingUpdateDto = z.input<typeof updateFinancingSchema>;
export type UpdateFinancingBalanceDto = z.infer<typeof updateFinancingBalanceSchema>;
export type ListFinancingsFilters = z.infer<typeof listFinancingsSchema>;

export interface MappedFinancing {
  id: string;
  userId: string;
  name: string;
  type: string;
  institution: string | null;
  institutionId: string | null;
  institution_id: string | null;
  totalAmount: number;
  outstandingAmount: number;
  monthlyPayment: number;
  interestRate: number | null;
  installmentsTotal: number;
  installmentsPaid: number;
  startDate: Date;
  endDate: Date | null;
  status: string;
  /** `open_finance` = vem do banco e so a sincronizacao altera. */
  source: string;
  description: string | null;
  sharedWithFamily: boolean;
  createdAt?: Date;
  updatedAt?: Date;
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

type SummaryFinancingRow = {
  totalAmount: unknown;
  outstandingAmount: unknown;
  monthlyPayment: unknown;
  type: string;
  installmentsTotal: number;
  installmentsPaid: number;
};

function mapFinancing(financing: any): MappedFinancing {
  return {
    id: financing.id,
    userId: financing.userId,
    name: financing.name,
    type: financing.type,
    institution: financing.institution ?? null,
    institutionId: financing.institutionId ?? null,
    institution_id: financing.institutionId ?? null,
    totalAmount: Number(financing.totalAmount),
    outstandingAmount: Number(financing.outstandingAmount),
    monthlyPayment: Number(financing.monthlyPayment),
    interestRate: financing.interestRate == null ? null : Number(financing.interestRate),
    installmentsTotal: financing.installmentsTotal,
    installmentsPaid: financing.installmentsPaid,
    startDate: financing.startDate,
    endDate: financing.endDate ?? null,
    status: financing.status,
    source: financing.source ?? 'manual',
    description: financing.description ?? null,
    sharedWithFamily: financing.sharedWithFamily ?? false,
    createdAt: financing.createdAt,
    updatedAt: financing.updatedAt,
    start_date: financing.startDate,
    end_date: financing.endDate ?? null,
    total_amount: Number(financing.totalAmount),
    outstanding_amount: Number(financing.outstandingAmount),
    monthly_payment: Number(financing.monthlyPayment),
    interest_rate: financing.interestRate == null ? null : Number(financing.interestRate),
    installments_total: financing.installmentsTotal,
    installments_paid: financing.installmentsPaid,
  };
}

type InvalidTotals = { invalidInstallments: true } | { invalidOutstanding: true };

/** Parcelas pagas <= total de parcelas e saldo devedor <= valor total (senao o "ja pago" fica negativo). */
function invalidTotals(values: {
  totalAmount: number;
  outstandingAmount: number;
  installmentsTotal: number;
  installmentsPaid: number;
}): InvalidTotals | null {
  if (values.installmentsPaid > values.installmentsTotal) return { invalidInstallments: true };
  if (values.outstandingAmount > values.totalAmount) return { invalidOutstanding: true };
  return null;
}

export class FinancingService {
  async list(
    userIdOrScope: string | DataScope,
    filters: ListFinancingsFilters,
  ): Promise<{ data: MappedFinancing[]; meta: { page: number; limit: number; total: number } }> {
    const { page, limit, type, status } = filters;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { ...ownedScopeWhere(asScope(userIdOrScope)) };
    if (type) where.type = type;
    if (status) where.status = status;

    const [data, total] = await Promise.all([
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
      meta: { page, limit, total },
    };
  }

  async getById(id: string, userId: string): Promise<MappedFinancing | null> {
    const financing = await prisma.financing.findFirst({
      where: { id, userId },
    });

    return financing ? mapFinancing(financing) : null;
  }

  async create(userId: string, body: FinancingCreateDto): Promise<MappedFinancing> {
    // FK do core: com o id de outro usuario o banco aceitaria o vinculo.
    await assertInstitutionOwnedBy(userId, body.institution_id);

    const financing = await prisma.financing.create({
      data: {
        userId,
        name: body.name,
        type: body.type,
        institution: body.institution ?? null,
        institutionId: body.institution_id ?? null,
        totalAmount: body.total_amount,
        outstandingAmount: body.outstanding_amount ?? body.total_amount,
        monthlyPayment: body.monthly_payment,
        interestRate: body.interest_rate ?? null,
        installmentsTotal: body.installments_total,
        installmentsPaid: body.installments_paid ?? 0,
        startDate: new Date(body.start_date),
        endDate: body.end_date ? new Date(body.end_date) : undefined,
        status: body.status,
        description: body.description ?? null,
        sharedWithFamily: body.shared_with_family ?? false,
      },
    });

    return mapFinancing(financing);
  }

  async update(
    id: string,
    userId: string,
    body: FinancingUpdateDto,
  ): Promise<MappedFinancing | { notFound: true } | InvalidTotals> {
    await assertInstitutionOwnedBy(userId, body.institution_id);

    const current = await prisma.financing.findFirst({
      where: { id, userId },
      select: { source: true, totalAmount: true, outstandingAmount: true, installmentsTotal: true, installmentsPaid: true },
    });

    // Conectado so muda o compartilhamento; manual confere o resultado junto com o que esta gravado.
    if (current && current.source !== 'open_finance') {
      const invalid = invalidTotals({
        totalAmount: body.total_amount ?? Number(current.totalAmount),
        outstandingAmount: body.outstanding_amount ?? Number(current.outstandingAmount),
        installmentsTotal: body.installments_total ?? current.installmentsTotal,
        installmentsPaid: body.installments_paid ?? current.installmentsPaid,
      });
      if (invalid) return invalid;
    }

    const result = await prisma.financing.updateMany({
      where: { id, userId },
      data: current?.source === 'open_finance' ? { sharedWithFamily: body.shared_with_family } : {
        name: body.name,
        type: body.type,
        institution: body.institution,
        institutionId: body.institution_id,
        totalAmount: body.total_amount,
        outstandingAmount: body.outstanding_amount ?? undefined,
        monthlyPayment: body.monthly_payment,
        interestRate: body.interest_rate,
        installmentsTotal: body.installments_total,
        installmentsPaid: body.installments_paid,
        startDate: body.start_date ? new Date(body.start_date) : undefined,
        endDate: body.end_date ? new Date(body.end_date) : undefined,
        status: body.status,
        description: body.description,
        sharedWithFamily: body.shared_with_family,
      },
    });

    if (result.count === 0) {
      return { notFound: true };
    }

    const updated = await prisma.financing.findFirst({ where: { id, userId } });
    return updated ? mapFinancing(updated) : { notFound: true };
  }

  async delete(id: string, userId: string): Promise<{ ok: true } | { notFound: true } | { readOnly: true }> {
    const current = await prisma.financing.findFirst({ where: { id, userId }, select: { source: true } });
    if (current?.source === 'open_finance') return { readOnly: true };

    const result = await prisma.financing.deleteMany({
      where: { id, userId },
    });

    return result.count === 0 ? { notFound: true } : { ok: true };
  }

  async summary(userIdOrScope: string | DataScope): Promise<FinancingSummary> {
    const financings = (await prisma.financing.findMany({
      where: { ...ownedScopeWhere(asScope(userIdOrScope)), status: 'active' },
      select: {
        totalAmount: true,
        outstandingAmount: true,
        monthlyPayment: true,
        type: true,
        installmentsTotal: true,
        installmentsPaid: true,
      },
    })) as unknown as SummaryFinancingRow[];

    const totalDebt = financings.reduce(
      (sum: number, item: SummaryFinancingRow) => sum + Number(item.outstandingAmount || 0),
      0,
    );
    const totalMonthlyPayment = financings.reduce(
      (sum: number, item: SummaryFinancingRow) => sum + Number(item.monthlyPayment || 0),
      0,
    );
    const totalOriginalAmount = financings.reduce(
      (sum: number, item: SummaryFinancingRow) => sum + Number(item.totalAmount || 0),
      0,
    );
    const totalPaid = totalOriginalAmount - totalDebt;
    const totalInstallmentsRemaining = financings.reduce(
      (sum: number, item: SummaryFinancingRow) => sum + (item.installmentsTotal - item.installmentsPaid),
      0,
    );

    const byType = financings.reduce<Record<string, { total: number; outstanding: number; monthly: number }>>(
      (acc: Record<string, { total: number; outstanding: number; monthly: number }>, item: SummaryFinancingRow) => {
        if (!acc[item.type]) {
          acc[item.type] = { total: 0, outstanding: 0, monthly: 0 };
        }

        acc[item.type].total += Number(item.totalAmount || 0);
        acc[item.type].outstanding += Number(item.outstandingAmount || 0);
        acc[item.type].monthly += Number(item.monthlyPayment || 0);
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
      count: financings.length,
    };
  }

  /**
   * Corrige o saldo devedor (e, se vier, as parcelas pagas). Nao cria transacao: o pagamento
   * aparece no extrato da conta, aqui so se acompanha quanto ainda falta. Saldo zero quita; saldo
   * acima de zero reabre um financiamento quitado.
   */
  async updateBalance(
    id: string,
    userId: string,
    body: UpdateFinancingBalanceDto,
  ): Promise<MappedFinancing | { notFound: true } | { readOnly: true } | InvalidTotals> {
    const financing = await prisma.financing.findFirst({ where: { id, userId } });

    if (!financing || financing.status === 'cancelled') return { notFound: true };
    if (financing.source === 'open_finance') return { readOnly: true };

    const invalid = invalidTotals({
      totalAmount: Number(financing.totalAmount),
      outstandingAmount: body.outstanding_amount,
      installmentsTotal: financing.installmentsTotal,
      installmentsPaid: body.installments_paid ?? financing.installmentsPaid,
    });
    if (invalid) return invalid;

    const updated = await prisma.financing.update({
      where: { id },
      data: {
        outstandingAmount: body.outstanding_amount,
        ...(body.installments_paid !== undefined ? { installmentsPaid: body.installments_paid } : {}),
        status: body.outstanding_amount === 0 ? 'paid_off' : 'active',
      },
    });

    return mapFinancing(updated);
  }
}

export const financingService = new FinancingService();
