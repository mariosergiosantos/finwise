import type { FinancingStatus, FinancingType, InvestmentStatus, InvestmentType, RateType } from '@prisma/client';
import type { PluggyInvestment, PluggyLoan } from '../../lib/pluggy.client';
import { prisma } from '../../lib/prisma';
import { todayInBrazil } from '../../lib/recurrence';
import { mapFinancing, mapInvestment } from './open-finance.position-mappers';
import type { PositionsGateway } from './positions-gateway';

function toDate(value: string | null): Date | null {
  return value ? new Date(value) : null;
}

/**
 * start_date e obrigatorio. Sem data da Pluggy vale o dia de hoje em Brasilia: o padrao do banco
 * (CURRENT_DATE, Postgres em UTC) ja e amanha depois das 21h.
 */
function startDateField(value: string | null): { startDate: Date } {
  return { startDate: value ? new Date(value) : todayInBrazil() };
}

/** Posicoes de Open Finance gravadas nas tabelas do proprio core-finance-service. */
export class LocalPositionsGateway implements PositionsGateway {
  async syncPositions(
    userId: string,
    connectionId: string,
    institution: string,
    investments: PluggyInvestment[],
    loans: PluggyLoan[],
    institutionId?: string,
    accountId?: string,
  ): Promise<void> {
    const lastSyncedAt = new Date();
    const linked = institutionId ? { institutionId } : {};
    // `accountId` so vale para investimentos: financiamentos nao tem conta de investimentos.
    const investmentLink = { ...linked, ...(accountId ? { accountId } : {}) };
    const origin = { userId, connectionId, source: 'open_finance' as const, sharedWithFamily: false };

    for (const pluggyInvestment of investments) {
      const { externalId, startDate, endDate, type, status, rateType, ...position } = mapInvestment(pluggyInvestment);
      const fields = {
        ...position,
        type: type as InvestmentType,
        status: status as InvestmentStatus,
        rateType: rateType as RateType | null,
        institution,
        ...investmentLink,
        endDate: toDate(endDate),
        lastSyncedAt,
      };

      await prisma.investment.upsert({
        where: { externalId },
        update: fields,
        create: { ...fields, ...origin, externalId, ...startDateField(startDate) },
      });
    }

    for (const pluggyLoan of loans) {
      const { externalId, startDate, endDate, type, status, ...position } = mapFinancing(pluggyLoan);
      const fields = {
        ...position,
        type: type as FinancingType,
        status: status as FinancingStatus,
        institution,
        ...linked,
        endDate: toDate(endDate),
        lastSyncedAt,
      };

      await prisma.financing.upsert({
        where: { externalId },
        update: fields,
        create: { ...fields, ...origin, externalId, ...startDateField(startDate) },
      });
    }
  }

  async deletePositions(userId: string, connectionId: string): Promise<void> {
    const where = { userId, connectionId, source: 'open_finance' as const };

    await prisma.investment.deleteMany({ where });
    await prisma.financing.deleteMany({ where });
  }

  /** Sem conexao a posicao deixa de ser espelho do banco e volta a ser editavel. */
  async detachPositions(userId: string, connectionId: string): Promise<void> {
    const args = {
      where: { userId, connectionId, source: 'open_finance' as const },
      data: { source: 'manual' as const, connectionId: null, externalId: null },
    };

    await prisma.investment.updateMany(args);
    await prisma.financing.updateMany(args);
  }

  async countPositionsByAccount(userId: string, accountId: string): Promise<number> {
    return prisma.investment.count({ where: { userId, accountId } });
  }
}

export const localPositionsGateway = new LocalPositionsGateway();
