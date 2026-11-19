import { prisma } from '../../lib/prisma';
import type { UpdateIncomePlanInput } from './income-plan.schema';

export interface IncomePlan {
  essentialPct: number;
  lifestylePct: number;
  futurePct: number;
  preset: string;
  /** false quando o usuario ainda nao escolheu: vale o padrao 50-30-20. */
  isCustomized: boolean;
}

export const DEFAULT_INCOME_PLAN: IncomePlan = {
  essentialPct: 50,
  lifestylePct: 30,
  futurePct: 20,
  preset: '50-30-20',
  isCustomized: false,
};

/** Plano de divisao da renda do usuario. Na visao familiar vale o plano de quem esta olhando. */
export class IncomePlanService {
  async get(userId: string): Promise<IncomePlan> {
    const plan = await prisma.userIncomePlan.findUnique({ where: { userId } });
    if (!plan) return { ...DEFAULT_INCOME_PLAN };

    return {
      essentialPct: plan.essentialPct,
      lifestylePct: plan.lifestylePct,
      futurePct: plan.futurePct,
      preset: plan.preset ?? 'custom',
      isCustomized: true,
    };
  }

  async update(userId: string, input: UpdateIncomePlanInput): Promise<IncomePlan> {
    const data = {
      essentialPct: input.essentialPct,
      lifestylePct: input.lifestylePct,
      futurePct: input.futurePct,
      preset: input.preset,
    };

    await prisma.userIncomePlan.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });

    return { ...data, isCustomized: true };
  }
}

export const incomePlanService = new IncomePlanService();
