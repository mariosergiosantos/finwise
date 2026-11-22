import { z } from 'zod';
import { assertAccountsOwnedBy, assertInstitutionOwnedBy } from '../../lib/account-ownership';
import { asScope, ownedScopeWhere, type DataScope } from '../../lib/data-scope';
import { escapeLikePattern } from '../../lib/like-pattern';
import { prisma } from '../../lib/prisma';
import { todayInBrazil } from '../../lib/recurrence';
import {
  investmentSchema,
  listInvestmentsSchema,
  updateInvestmentSchema,
} from './investment.schema';

export type InvestmentCreateDto = z.infer<typeof investmentSchema>;
export type InvestmentUpdateDto = z.infer<typeof updateInvestmentSchema>;
export type ListInvestmentsFilters = z.infer<typeof listInvestmentsSchema>;

export interface MappedInvestment {
  id: string;
  userId: string;
  name: string;
  type: string;
  institution: string | null;
  institutionId: string | null;
  institution_id: string | null;
  accountId: string | null;
  account_id: string | null;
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
  sharedWithFamily: boolean;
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
  /** Investido por conta de investimentos (id da conta no core); posicoes sem conta ficam de fora. */
  byAccount: Record<string, { invested: number; current: number }>;
  count: number;
}

type SummaryInvestmentRow = {
  amount: unknown;
  currentValue: unknown;
  type: string;
  institution: string | null;
  accountId: string | null;
};

function mapInvestment(investment: any): MappedInvestment {
  return {
    ...investment,
    institution: investment.institution ?? null,
    institutionId: investment.institutionId ?? null,
    institution_id: investment.institutionId ?? null,
    accountId: investment.accountId ?? null,
    account_id: investment.accountId ?? null,
    current_value: investment.currentValue == null ? null : Number(investment.currentValue),
    start_date: investment.startDate,
    end_date: investment.endDate ?? null,
    rate: investment.rate == null ? null : Number(investment.rate),
    rateType: investment.rateType ?? null,
    rate_type: investment.rateType ?? null,
    amount: Number(investment.amount),
    currentValue: Number(investment.currentValue ?? investment.amount),
    endDate: investment.endDate ?? null,
    description: investment.description ?? null,
    sharedWithFamily: investment.sharedWithFamily ?? false,
  };
}

/** Conta e instituicao sao FKs do core: com o id de outro usuario o banco aceitaria o vinculo. */
async function assertLinksOwnedBy(
  userId: string,
  body: { account_id?: string | null; institution_id?: string | null },
): Promise<void> {
  await assertAccountsOwnedBy(userId, [body.account_id]);
  await assertInstitutionOwnedBy(userId, body.institution_id);
}

export class InvestmentService {
  async list(
    userIdOrScope: string | DataScope,
    filters: ListInvestmentsFilters,
  ): Promise<{ data: MappedInvestment[]; meta: { page: number; limit: number; total: number } }> {
    const { page, limit, type, status, includeRedeemed, search, institution } = filters;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { ...ownedScopeWhere(asScope(userIdOrScope)) };
    if (type) where.type = type;
    if (status) where.status = status;
    else if (!includeRedeemed) where.status = { not: 'redeemed' };
    if (search) where.name = { contains: escapeLikePattern(search), mode: 'insensitive' };
    if (institution) where.institution = { contains: escapeLikePattern(institution), mode: 'insensitive' };

    const [data, total] = await Promise.all([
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
      meta: { page, limit, total },
    };
  }

  /** Posicoes (de qualquer status) atreladas a uma conta de investimentos do usuario. */
  async countByAccount(userId: string, accountId: string): Promise<number> {
    return prisma.investment.count({ where: { userId, accountId } });
  }

  async getById(id: string, userId: string): Promise<MappedInvestment | null> {
    const investment = await prisma.investment.findFirst({
      where: { id, userId },
    });

    return investment ? mapInvestment(investment) : null;
  }

  async create(userId: string, body: InvestmentCreateDto): Promise<MappedInvestment> {
    await assertLinksOwnedBy(userId, body);

    const investment = await prisma.investment.create({
      data: {
        userId,
        name: body.name,
        type: body.type,
        institution: body.institution ?? null,
        institutionId: body.institution_id ?? null,
        accountId: body.account_id ?? null,
        amount: body.amount,
        currentValue: body.current_value ?? body.amount,
        // Sem data informada vale o dia de hoje em Brasilia: o dia UTC ja e amanha depois das 21h.
        startDate: body.start_date ? new Date(body.start_date) : todayInBrazil(),
        endDate: body.end_date ? new Date(body.end_date) : undefined,
        rate: body.rate ?? null,
        rateType: body.rate_type ?? null,
        status: body.status,
        description: body.description ?? null,
        sharedWithFamily: body.shared_with_family ?? false,
      },
    });

    return mapInvestment(investment);
  }

  async update(
    id: string,
    userId: string,
    body: InvestmentUpdateDto,
  ): Promise<MappedInvestment | { notFound: true }> {
    await assertLinksOwnedBy(userId, body);

    const current = await prisma.investment.findFirst({ where: { id, userId }, select: { source: true } });

    const result = await prisma.investment.updateMany({
      where: { id, userId },
      data: current?.source === 'open_finance' ? { sharedWithFamily: body.shared_with_family } : {
        name: body.name,
        type: body.type,
        institution: body.institution,
        institutionId: body.institution_id,
        accountId: body.account_id,
        amount: body.amount,
        currentValue: body.current_value,
        startDate: body.start_date ? new Date(body.start_date) : undefined,
        // null limpa a data; omitido nao mexe (WEA-05).
        endDate: body.end_date === null ? null : body.end_date ? new Date(body.end_date) : undefined,
        rate: body.rate,
        rateType: body.rate_type,
        status: body.status,
        description: body.description,
        sharedWithFamily: body.shared_with_family,
      },
    });

    if (result.count === 0) {
      return { notFound: true };
    }

    const updated = await prisma.investment.findFirst({ where: { id, userId } });
    return updated ? mapInvestment(updated) : { notFound: true };
  }

  async delete(id: string, userId: string): Promise<{ ok: true } | { notFound: true } | { readOnly: true }> {
    const current = await prisma.investment.findFirst({ where: { id, userId }, select: { source: true } });
    if (current?.source === 'open_finance') return { readOnly: true };

    const result = await prisma.investment.deleteMany({
      where: { id, userId },
    });

    return result.count === 0 ? { notFound: true } : { ok: true };
  }

  async summary(
    userIdOrScope: string | DataScope,
    filters: Pick<ListInvestmentsFilters, 'type' | 'search' | 'institution'> = {},
  ): Promise<InvestmentSummary> {
    const { type, search, institution } = filters;
    const where: Record<string, unknown> = { ...ownedScopeWhere(asScope(userIdOrScope)), status: 'active' };
    if (type) where.type = type;
    if (search) where.name = { contains: escapeLikePattern(search), mode: 'insensitive' };
    if (institution) where.institution = { contains: escapeLikePattern(institution), mode: 'insensitive' };

    const investments = (await prisma.investment.findMany({
      where,
      select: {
        amount: true,
        currentValue: true,
        type: true,
        institution: true,
        accountId: true,
      },
    })) as unknown as SummaryInvestmentRow[];

    const totalInvested = investments.reduce(
      (sum: number, item: SummaryInvestmentRow) => sum + Number(item.amount || 0),
      0,
    );
    const totalCurrentValue = investments.reduce(
      (sum: number, item: SummaryInvestmentRow) => sum + Number(item.currentValue ?? item.amount ?? 0),
      0,
    );
    const totalReturns = totalCurrentValue - totalInvested;
    const returnPercentage = totalInvested > 0 ? (totalReturns / totalInvested) * 100 : 0;

    const byType = investments.reduce<Record<string, { invested: number; current: number }>>(
      (acc: Record<string, { invested: number; current: number }>, item: SummaryInvestmentRow) => {
        const key = item.type;
        if (!acc[key]) {
          acc[key] = { invested: 0, current: 0 };
        }

        acc[key].invested += Number(item.amount || 0);
        acc[key].current += Number(item.currentValue ?? item.amount ?? 0);
        return acc;
      },
      {},
    );

    const byInstitution = investments.reduce<Record<string, { invested: number; current: number }>>(
      (acc: Record<string, { invested: number; current: number }>, item: SummaryInvestmentRow) => {
        const key = item.institution || 'Outros';
        if (!acc[key]) {
          acc[key] = { invested: 0, current: 0 };
        }

        acc[key].invested += Number(item.amount || 0);
        acc[key].current += Number(item.currentValue ?? item.amount ?? 0);
        return acc;
      },
      {},
    );

    const byAccount: Record<string, { invested: number; current: number }> = {};
    for (const item of investments) {
      if (!item.accountId) continue;
      const entry = (byAccount[item.accountId] ??= { invested: 0, current: 0 });
      entry.invested += Number(item.amount || 0);
      entry.current += Number(item.currentValue ?? item.amount ?? 0);
    }

    return {
      totalInvested: Number(totalInvested.toFixed(2)),
      totalCurrentValue: Number(totalCurrentValue.toFixed(2)),
      totalReturns: Number(totalReturns.toFixed(2)),
      returnPercentage: Number(returnPercentage.toFixed(2)),
      byType,
      byInstitution,
      byAccount,
      count: investments.length,
    };
  }
}

export const investmentService = new InvestmentService();
