import { randomUUID } from 'crypto';
import { prisma } from '../../lib/prisma';
import { todayInBrazil } from '../../lib/recurrence';
import { transferLeg } from '../transactions/transfer-legs';

export type MovementKind = 'contribution' | 'withdrawal' | 'yield' | 'loss';

export interface AddMovementInput {
  kind: MovementKind;
  amount: number;
  occurredAt?: Date;
  note?: string | null;
  /** Conta de origem (aporte) ou de destino (resgate). So conta manual, de movimento (nao investimento nem cartao). */
  accountId?: string | null;
}

export interface MappedInvestmentMovement {
  id: string;
  investmentId: string;
  kind: MovementKind;
  amount: number;
  costDelta: number;
  valueDelta: number;
  occurredAt: Date;
  note: string | null;
  createdAt: Date;
}

type AddMovementProblem =
  | { notFound: true }
  | { readOnly: true }
  | { notActive: true }
  | { insufficient: true }
  | { invalidAccount: true }
  | { connectedAccount: true };

const cents = (value: unknown) => Math.round(Number(value) * 100);
const money = (valueInCents: number) => valueInCents / 100;

/**
 * Efeito de um movimento na posicao, em centavos: `costDelta` no valor aplicado e `valueDelta` no
 * valor atual. O resgate tira o aplicado na mesma proporcao do valor atual (preco medio), entao
 * o rendimento acumulado continua sendo a diferenca entre os dois. Devolve null quando o
 * resgate ou a perda passa do valor atual.
 */
export function computeMovementEffect(
  kind: MovementKind,
  amount: number,
  cost: number,
  value: number,
): { costDelta: number; valueDelta: number } | null {
  switch (kind) {
    case 'contribution':
      return { costDelta: amount, valueDelta: amount };
    case 'yield':
      return { costDelta: 0, valueDelta: amount };
    case 'loss':
      return amount > value ? null : { costDelta: 0, valueDelta: -amount };
    case 'withdrawal': {
      if (value <= 0 || amount > value) return null;
      const costOut = amount === value ? cost : Math.round((cost * amount) / value);
      return { costDelta: -costOut, valueDelta: -amount };
    }
  }
}

function mapMovement(row: any): MappedInvestmentMovement {
  return {
    id: row.id,
    investmentId: row.investmentId,
    kind: row.kind,
    amount: Number(row.amount),
    costDelta: Number(row.costDelta),
    valueDelta: Number(row.valueDelta),
    occurredAt: row.occurredAt,
    note: row.note ?? null,
    createdAt: row.createdAt,
  };
}

const LEG_DESCRIPTION: Record<'contribution' | 'withdrawal', (name: string) => string> = {
  contribution: (name) => `Aporte em ${name}`,
  withdrawal: (name) => `Resgate de ${name}`,
};

/**
 * Aportes, resgates, rendimentos e perdas de uma posicao. Cada movimento muda `amount` (aplicado) e
 * `currentValue` da posicao no mesmo `$transaction`; aporte e resgate com conta informada tambem
 * criam uma ponta fora dos totais (a outra metade e a propria posicao).
 */
export class InvestmentMovementService {
  async listMovements(userId: string, investmentId: string): Promise<{ data: MappedInvestmentMovement[] } | { notFound: true }> {
    const investment = await prisma.investment.findFirst({ where: { id: investmentId, userId }, select: { id: true } });
    if (!investment) return { notFound: true };

    const rows = await prisma.investmentMovement.findMany({
      where: { investmentId, userId },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
    });
    return { data: rows.map(mapMovement) };
  }

  async addMovement(
    userId: string,
    investmentId: string,
    input: AddMovementInput,
  ): Promise<{ movement: MappedInvestmentMovement } | AddMovementProblem> {
    return prisma.$transaction(async (tx) => {
      const investment = await tx.investment.findFirst({ where: { id: investmentId, userId } });
      if (!investment) return { notFound: true } as const;
      if (investment.source === 'open_finance') return { readOnly: true } as const;
      if (investment.status !== 'active') return { notActive: true } as const;

      const cost = cents(investment.amount);
      const value = cents(investment.currentValue ?? investment.amount);
      const effect = computeMovementEffect(input.kind, cents(input.amount), cost, value);
      if (!effect) return { insufficient: true } as const;

      if (input.accountId) {
        const account = await tx.account.findFirst({
          where: { id: input.accountId, userId },
          select: { id: true, type: true, source: true },
        });
        if (!account || account.type === 'investment' || account.type === 'credit_card') return { invalidAccount: true } as const;
        if (account.source === 'open_finance') return { connectedAccount: true } as const;
      }

      const movementId = randomUUID();
      const date = input.occurredAt ?? todayInBrazil();
      const movement = await tx.investmentMovement.create({
        data: {
          id: movementId,
          userId,
          investmentId,
          kind: input.kind,
          amount: input.amount,
          costDelta: money(effect.costDelta),
          valueDelta: money(effect.valueDelta),
          occurredAt: date,
          note: input.note ?? null,
        },
      });

      const newValue = value + effect.valueDelta;
      await tx.investment.update({
        where: { id: investmentId },
        data: {
          amount: money(cost + effect.costDelta),
          currentValue: money(newValue),
          ...(input.kind === 'withdrawal' && newValue === 0 ? { status: 'redeemed' as const } : {}),
        },
      });

      if (input.accountId && (input.kind === 'contribution' || input.kind === 'withdrawal')) {
        await tx.transaction.create({
          data: transferLeg(
            { userId, amount: input.amount, date, transferGroupId: randomUUID(), investmentMovementId: movementId },
            {
              type: input.kind === 'contribution' ? 'expense' : 'income',
              accountId: input.accountId,
              description: LEG_DESCRIPTION[input.kind](investment.name),
            },
          ),
        });
      }

      return { movement: mapMovement(movement) };
    });
  }

  /**
   * Desfaz o movimento: devolve a posicao ao que era e apaga as pontas na conta. Recusa quando
   * isso deixaria o aplicado ou o valor atual negativo (ha movimentos posteriores que dependem dele).
   * Sem `investmentId`, vale para qualquer movimento do usuario (exclusao pela ponta, no extrato).
   */
  async deleteMovement(
    userId: string,
    movementId: string,
    investmentId?: string,
  ): Promise<{ ok: true } | { notFound: true } | { conflict: true }> {
    return prisma.$transaction(async (tx) => {
      const movement = await tx.investmentMovement.findFirst({
        where: { id: movementId, userId, ...(investmentId ? { investmentId } : {}) },
      });
      if (!movement) return { notFound: true } as const;

      const investment = await tx.investment.findFirst({ where: { id: movement.investmentId, userId } });
      if (!investment) return { notFound: true } as const;

      const cost = cents(investment.amount) - cents(movement.costDelta);
      const value = cents(investment.currentValue ?? investment.amount) - cents(movement.valueDelta);
      if (cost < 0 || value < 0) return { conflict: true } as const;

      // As pontas saem antes: a FK as soltaria (SetNull) em vez de apaga-las.
      await tx.transaction.deleteMany({ where: { userId, investmentMovementId: movementId } });
      await tx.investmentMovement.delete({ where: { id: movementId } });
      await tx.investment.update({
        where: { id: investment.id },
        data: {
          amount: money(cost),
          currentValue: money(value),
          ...(movement.kind === 'withdrawal' && investment.status === 'redeemed' && value > 0 ? { status: 'active' as const } : {}),
        },
      });

      return { ok: true } as const;
    });
  }
}

export const investmentMovementService = new InvestmentMovementService();
