import { getCurrentPlanInfo } from './current-plan';
import { FamilyMemberStatus, PlanType, SubscriptionStatus } from '@prisma/client';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userSubscription: { findUnique: jest.fn() },
    familyMember: { findUnique: jest.fn() },
    familyGroup: { findUnique: jest.fn() },
    plan: { findUniqueOrThrow: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';

const UID = 'user-uuid';
const FREE_ID = 'free-plan-id';

const freeFeatures = [
  { id: 'f1', planId: FREE_ID, featureKey: 'transactions_per_month', limit: 50, createdAt: new Date() },
  { id: 'f2', planId: FREE_ID, featureKey: 'budgets_active', limit: 3, createdAt: new Date() },
];

function makeFreeSub(overrides: Record<string, any> = {}) {
  return {
    id: 'sub-uuid',
    userId: UID,
    planId: FREE_ID,
    status: SubscriptionStatus.ACTIVE,
    trialEndsAt: null,
    hadTrial: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    plan: {
      id: FREE_ID,
      type: PlanType.FREE,
      name: 'Gratuito',
      price: 0,
      description: null,
      isActive: true,
      features: freeFeatures,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    ...overrides,
  };
}

describe('getCurrentPlanInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
  });

  it('retorna FREE fallback quando subscription não existe', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

    const info = await getCurrentPlanInfo(UID);

    expect(info.planType).toBe(PlanType.FREE);
    expect(info.effectivePlanType).toBe(PlanType.FREE);
    expect(info.isFamilyMember).toBe(false);
    expect(info.isFamilyOwner).toBe(false);
  });

  it('retorna FREE fallback com hadTrial=true quando trial expirado', async () => {
    const pastDate = new Date(Date.now() - 1000);
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(
      makeFreeSub({
        status: SubscriptionStatus.TRIAL,
        trialEndsAt: pastDate,
        hadTrial: true,
        plan: {
          id: 'pro-id',
          type: PlanType.PRO,
          name: 'Pro ✦',
          price: 29,
          description: null,
          isActive: true,
          features: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      })
    );

    const info = await getCurrentPlanInfo(UID);

    // Trial expirado → trata como FREE
    expect(info.planType).toBe(PlanType.FREE);
    expect(info.effectivePlanType).toBe(PlanType.FREE);
    expect(info.hadTrial).toBe(true);
  });

  it('retorna FREE fallback quando erro Prisma P2021 (tabela não existe)', async () => {
    const { Prisma } = jest.requireActual('@prisma/client');
    const p2021Error = new Prisma.PrismaClientKnownRequestError('Table does not exist', {
      code: 'P2021',
      clientVersion: '5.0.0',
    });
    (prisma.userSubscription.findUnique as jest.Mock).mockRejectedValue(p2021Error);

    const info = await getCurrentPlanInfo(UID);

    expect(info.planType).toBe(PlanType.FREE);
    expect(info.effectivePlanType).toBe(PlanType.FREE);
  });

  it('relança erro quando não é erro de schema ausente', async () => {
    const genericError = new Error('DB connection failed');
    (prisma.userSubscription.findUnique as jest.Mock).mockRejectedValue(genericError);

    await expect(getCurrentPlanInfo(UID)).rejects.toThrow('DB connection failed');
  });

  it('retorna info de plano não-FREE sem verificar familia (branch plan.type !== FREE)', async () => {
    const PRO_ID = 'pro-plan-id';
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(
      makeFreeSub({
        planId: PRO_ID,
        status: SubscriptionStatus.ACTIVE,
        plan: {
          id: PRO_ID,
          type: PlanType.PRO,
          name: 'Pro ✦',
          price: 29,
          description: null,
          isActive: true,
          features: [
            { id: 'p1', planId: PRO_ID, featureKey: 'ai_categorization', limit: null, createdAt: new Date() },
          ],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      })
    );

    const info = await getCurrentPlanInfo(UID);

    expect(info.planType).toBe(PlanType.PRO);
    expect(info.effectivePlanType).toBe(PlanType.PRO);
    expect(info.isFamilyMember).toBe(false);
    // familyMember.findUnique NOT called when plan is not FREE
    expect(prisma.familyMember.findUnique).not.toHaveBeenCalled();
  });
});
