import { prisma } from '../../lib/prisma';
import type { SyncPositionsInput } from './open-finance.schema';

function toDate(value: string | null): Date | null {
  return value ? new Date(value) : null;
}

/** Data ausente fica de fora para valer o padrao do banco, ja que start_date e obrigatorio. */
function startDateField(value: string | null): { startDate: Date } | Record<string, never> {
  return value ? { startDate: new Date(value) } : {};
}

export class OpenFinancePositionsService {
  async sync(input: SyncPositionsInput): Promise<void> {
    const { userId, connectionId, institution, institutionId, accountId, investments, financings } = input;
    const lastSyncedAt = new Date();
    const linked = institutionId ? { institutionId } : {};
    // `accountId` so vale para investimentos: financiamentos nao tem conta de investimentos.
    const investmentLink = { ...linked, ...(accountId ? { accountId } : {}) };
    const origin = { userId, connectionId, source: 'open_finance' as const, sharedWithFamily: false };

    for (const { externalId, startDate, endDate, ...position } of investments) {
      const fields = { ...position, institution, ...investmentLink, endDate: toDate(endDate), lastSyncedAt };

      await prisma.investment.upsert({
        where: { externalId },
        update: fields,
        create: { ...fields, ...origin, externalId, ...startDateField(startDate) },
      });
    }

    for (const { externalId, startDate, endDate, ...position } of financings) {
      const fields = { ...position, institution, ...linked, endDate: toDate(endDate), lastSyncedAt };

      await prisma.financing.upsert({
        where: { externalId },
        update: fields,
        create: { ...fields, ...origin, externalId, ...startDateField(startDate) },
      });
    }
  }

  async delete(userId: string, connectionId: string): Promise<void> {
    const where = { userId, connectionId, source: 'open_finance' as const };

    await prisma.investment.deleteMany({ where });
    await prisma.financing.deleteMany({ where });
  }

  /** Sem conexao a posicao deixa de ser espelho do banco e volta a ser editavel. */
  async detach(userId: string, connectionId: string): Promise<void> {
    const args = {
      where: { userId, connectionId, source: 'open_finance' as const },
      data: { source: 'manual' as const, connectionId: null, externalId: null },
    };

    await prisma.investment.updateMany(args);
    await prisma.financing.updateMany(args);
  }
}

export const openFinancePositionsService = new OpenFinancePositionsService();
