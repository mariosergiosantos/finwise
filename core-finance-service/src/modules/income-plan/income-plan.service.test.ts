jest.mock('../../lib/prisma', () => ({
  prisma: {
    userIncomePlan: { findUnique: jest.fn(), upsert: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { DEFAULT_INCOME_PLAN, IncomePlanService } from './income-plan.service';

const service = new IncomePlanService();
const findUnique = prisma.userIncomePlan.findUnique as jest.Mock;
const upsert = prisma.userIncomePlan.upsert as jest.Mock;

beforeEach(() => jest.resetAllMocks());

describe('IncomePlanService', () => {
  it('sem plano salvo, devolve o padrão 50-30-20 (cópia, não a constante)', async () => {
    findUnique.mockResolvedValue(null);

    const plan = await service.get('user-1');

    expect(plan).toEqual(DEFAULT_INCOME_PLAN);
    expect(plan).not.toBe(DEFAULT_INCOME_PLAN);
    expect(findUnique).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });

  it('com plano salvo, devolve os percentuais do usuário', async () => {
    findUnique.mockResolvedValue({ userId: 'user-1', essentialPct: 70, lifestylePct: 20, futurePct: 10, preset: '70-20-10' });

    await expect(service.get('user-1')).resolves.toEqual({
      essentialPct: 70, lifestylePct: 20, futurePct: 10, preset: '70-20-10', isCustomized: true,
    });
  });

  it('plano antigo sem modelo vira personalizado', async () => {
    findUnique.mockResolvedValue({ userId: 'user-1', essentialPct: 55, lifestylePct: 25, futurePct: 20, preset: null });

    await expect(service.get('user-1')).resolves.toMatchObject({ preset: 'custom', isCustomized: true });
  });

  it('salva com upsert escopado pelo usuário', async () => {
    upsert.mockResolvedValue({});

    const plan = await service.update('user-1', { essentialPct: 55, lifestylePct: 25, futurePct: 20, preset: 'custom' });

    expect(plan).toEqual({ essentialPct: 55, lifestylePct: 25, futurePct: 20, preset: 'custom', isCustomized: true });
    expect(upsert).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      create: { userId: 'user-1', essentialPct: 55, lifestylePct: 25, futurePct: 20, preset: 'custom' },
      update: { essentialPct: 55, lifestylePct: 25, futurePct: 20, preset: 'custom' },
    });
  });
});
