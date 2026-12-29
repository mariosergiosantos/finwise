import { randomUUID } from 'crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { todayInBrazil } from '../../lib/recurrence';
import { transferLeg } from '../transactions/transfer-legs';

export type MovementKind = 'contribution' | 'withdrawal' | 'yield' | 'loss';

export interface AddMovementInput {
  kind: MovementKind;
  amount: number;
  occurredAt?: Date;
  note?: string | null;
  /** Conta de origem (aporte) ou de destino (resgate). So conta manual; conta de cartao nao vale. A conta `investment` e o caixa da corretora. */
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

/**
 * Serializa os movimentos de uma mesma posicao (WEA-01): cada um le `amount`/`currentValue` e grava
 * valores absolutos, entao dois simultaneos perdiam atualizacao. O lock vale ate o fim do
 * `$transaction` e e por posicao, nao bloqueia as demais.
 *
 * Serializa SO os movimentos (aporte, resgate, rendimento): a edicao direta da posicao
 * (`InvestmentService.update`) e o sync do Open Finance nao pegam este lock e podem correr com um
 * movimento em andamento.
 */
async function lockPosition(tx: Prisma.TransactionClient, investmentId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`investment:${investmentId}`}))`;
}

const LEG_DESCRIPTION: Record<'contribution' | 'withdrawal', (name: string) => string> = {
  contribution: (name) => `Aporte em ${name}`,
  withdrawal: (name) => `Resgate de ${name}`,
};

/**
 * Aportes, resgates, rendimentos e perdas de uma posicao. Cada movimento muda `amount` (aplicado) e
 * `currentValue` da posicao no mesmo `$transaction`; aporte e resgate com conta informada tambem
 * criam uma ponta (a outra metade e a propria posicao): conta nos totais, menos no caixa da corretora.
 */
const LEG_CATEGORY = {
  contribution: { name: 'Investimentos', parent: 'Financeiro' },
  withdrawal: { name: 'Resgate de investimento', parent: 'Receitas' },
};

/** Categoria de sistema da ponta; sem ela a ponta conta do mesmo jeito, so que sem categoria. */
async function legCategory(tx: Prisma.TransactionClient, kind: 'contribution' | 'withdrawal') {
  const { name, parent } = LEG_CATEGORY[kind];
  const category = await tx.category.findFirst({
    where: { isSystem: true, name, parent: { name: parent } },
    select: { id: true, parentId: true },
  });
  return { categoryId: category?.parentId ?? null, subCategoryId: category?.id ?? null };
}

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
      await lockPosition(tx, investmentId);
      const investment = await tx.investment.findFirst({ where: { id: investmentId, userId } });
      if (!investment) return { notFound: true } as const;
      if (investment.source === 'open_finance') return { readOnly: true } as const;
      if (investment.status !== 'active') return { notActive: true } as const;

      const cost = cents(investment.amount);
      const value = cents(investment.currentValue ?? investment.amount);
      const effect = computeMovementEffect(input.kind, cents(input.amount), cost, value);
      if (!effect) return { insufficient: true } as const;

      let cashAccount = false;
      if (input.accountId) {
        const account = await tx.account.findFirst({
          where: { id: input.accountId, userId },
          select: { id: true, type: true, source: true, archivedAt: true },
        });
        // A conta `investment` (caixa da corretora) vale como origem do aporte e destino do resgate: sem
        // isso o dinheiro transferido para a corretora e a posicao criada somariam duas vezes (WEA-03).
        // Sem checagem de saldo, como nas contas comuns: o caixa pode ficar negativo ate a pessoa ajustar.
        // Conta arquivada fica fora do resumo (`getSummary`): a ponta sumiria e o patrimonio subiria sem ela.
        if (!account || account.type === 'credit_card' || account.archivedAt) return { invalidAccount: true } as const;
        if (account.source === 'open_finance') return { connectedAccount: true } as const;
        cashAccount = account.type === 'investment';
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
        // No caixa da corretora o dinheiro ja contou quando foi transferido para la.
        const counted = cashAccount ? undefined : await legCategory(tx, input.kind);
        await tx.transaction.create({
          data: transferLeg(
            { userId, amount: input.amount, date, transferGroupId: randomUUID(), investmentMovementId: movementId },
            {
              type: input.kind === 'contribution' ? 'expense' : 'income',
              accountId: input.accountId,
              description: LEG_DESCRIPTION[input.kind](investment.name),
              ...(counted ? { counted } : {}),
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
      const where = { id: movementId, userId, ...(investmentId ? { investmentId } : {}) };
      const found = await tx.investmentMovement.findFirst({ where });
      if (!found) return { notFound: true } as const;

      // Trava a posicao do movimento e le de novo: outro pedido pode ter apagado este movimento ou
      // mexido na posicao enquanto esperavamos o lock.
      await lockPosition(tx, found.investmentId);
      const movement = await tx.investmentMovement.findFirst({ where });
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
