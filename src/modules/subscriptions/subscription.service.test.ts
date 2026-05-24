import { SubscriptionService } from './subscription.service';
import { FamilyMemberStatus, PlanType, SubscriptionStatus } from '@prisma/client';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userSubscription: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
    plan: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn(), findMany: jest.fn() },
    familyGroup: { findUnique: jest.fn(), create: jest.fn() },
    familyMember: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    user: { findUnique: jest.fn() },
  },
}));

jest.mock('../../lib/redis', () => ({
  redis: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
  },
}));

import { prisma } from '../../lib/prisma';
import { redis } from '../../lib/redis';

const UID = 'user-uuid';
const FREE_ID = 'free-plan-uuid';
const PRO_ID = 'pro-plan-uuid';

const freeFeatures = [
  { id: 'f1', planId: FREE_ID, featureKey: 'transactions_per_month', limit: 50, createdAt: new Date() },
  { id: 'f2', planId: FREE_ID, featureKey: 'budgets_active', limit: 3, createdAt: new Date() },
];

const proFeatures = [
  { id: 'f3', planId: PRO_ID, featureKey: 'transactions_per_month', limit: null, createdAt: new Date() },
  { id: 'f4', planId: PRO_ID, featureKey: 'budgets_active', limit: null, createdAt: new Date() },
  { id: 'f5', planId: PRO_ID, featureKey: 'ai_categorization', limit: null, createdAt: new Date() },
  { id: 'f6', planId: PRO_ID, featureKey: 'invoice_parsing', limit: null, createdAt: new Date() },
  { id: 'f7', planId: PRO_ID, featureKey: 'advanced_analytics', limit: null, createdAt: new Date() },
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

function makeTrialSub(trialEndsAt: Date) {
  return makeFreeSub({
    planId: PRO_ID,
    status: SubscriptionStatus.TRIAL,
    trialEndsAt,
    hadTrial: true,
    plan: {
      id: PRO_ID,
      type: PlanType.PRO,
      name: 'Pro ✦',
      price: 29,
      description: null,
      isActive: true,
      features: proFeatures,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });
}

describe('SubscriptionService', () => {
  let service: SubscriptionService;

  beforeEach(() => {
    jest.clearAllMocks();
    (redis.get as jest.Mock).mockResolvedValue(null);
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    service = new SubscriptionService();
  });

  describe('listPlans', () => {
    it('retorna lista de planos ativos com preço convertido para Number', async () => {
      (prisma.plan.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'p1',
          name: 'Gratuito',
          type: PlanType.FREE,
          price: '0',
          description: null,
          features: [{ featureKey: 'transactions_per_month', limit: 50 }],
        },
        {
          id: 'p2',
          name: 'Pro ✦',
          type: PlanType.PRO,
          price: '29',
          description: 'Plano completo',
          features: [
            { featureKey: 'ai_categorization', limit: null },
            { featureKey: 'transactions_per_month', limit: null },
          ],
        },
      ]);

      const result = await service.listPlans();

      expect(prisma.plan.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        include: { features: true },
        orderBy: { price: 'asc' },
      });
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        id: 'p1',
        name: 'Gratuito',
        type: PlanType.FREE,
        price: 0,
        description: null,
        features: [{ featureKey: 'transactions_per_month', limit: 50 }],
      });
      expect(result[1]).toEqual({
        id: 'p2',
        name: 'Pro ✦',
        type: PlanType.PRO,
        price: 29,
        description: 'Plano completo',
        features: expect.arrayContaining([
          { featureKey: 'ai_categorization', limit: null },
          { featureKey: 'transactions_per_month', limit: null },
        ]),
      });
    });

    it('retorna lista vazia quando não há planos ativos', async () => {
      (prisma.plan.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.listPlans();

      expect(result).toEqual([]);
    });

    it('mapeia features corretamente incluindo limite nulo', async () => {
      (prisma.plan.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'p3',
          name: 'Família',
          type: PlanType.FAMILY,
          price: '49',
          description: 'Plano familiar',
          features: [
            { featureKey: 'family_members', limit: 4 },
            { featureKey: 'ai_categorization', limit: null },
          ],
        },
      ]);

      const result = await service.listPlans();

      expect(result[0].features).toEqual([
        { featureKey: 'family_members', limit: 4 },
        { featureKey: 'ai_categorization', limit: null },
      ]);
      expect(typeof result[0].price).toBe('number');
    });
  });

  describe('hasFeatureAccess', () => {
    it('nega ai_categorization para usuário FREE', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());

      const result = await service.hasFeatureAccess(UID, 'ai_categorization');

      expect(result).toBe(false);
    });

    it('permite ai_categorization durante trial PRO ativo', async () => {
      const future = new Date(Date.now() + 86400000 * 3);
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeTrialSub(future));

      const result = await service.hasFeatureAccess(UID, 'ai_categorization');

      expect(result).toBe(true);
    });

    it('reverte para FREE após trial expirado e nega ai_categorization', async () => {
      const past = new Date(Date.now() - 1000);
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeTrialSub(past));
      (prisma.plan.findUniqueOrThrow as jest.Mock).mockResolvedValue(makeFreeSub().plan);
      (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

      const result = await service.hasFeatureAccess(UID, 'ai_categorization');

      expect(result).toBe(false);
      expect(prisma.userSubscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: SubscriptionStatus.ACTIVE }),
        })
      );
    });

    it('permite transactions_per_month (feature de limite) para FREE', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());

      // transactions_per_month está no plano FREE com limit=50, então hasFeatureAccess = true
      const result = await service.hasFeatureAccess(UID, 'transactions_per_month');

      expect(result).toBe(true);
    });

    it('usa cache Redis quando disponível e trial ainda não expirou', async () => {
      const cachedInfo = JSON.stringify({
        planType: 'PRO',
        effectivePlanType: 'PRO',
        planName: 'Pro ✦',
        status: 'TRIAL',
        features: [{ featureKey: 'ai_categorization', limit: null }],
        hadTrial: true,
        trialEndsAt: new Date(Date.now() + 86400000).toISOString(),
        daysLeftInTrial: 1,
        isFamilyMember: false,
        familyGroupId: null,
        isFamilyOwner: false,
      });
      (redis.get as jest.Mock).mockResolvedValue(cachedInfo);

      const result = await service.hasFeatureAccess(UID, 'ai_categorization');

      expect(result).toBe(true);
      expect(prisma.userSubscription.findUnique).not.toHaveBeenCalled();
    });

    it('invalida cache quando trial expirado está em cache', async () => {
      const expiredCache = JSON.stringify({
        planType: 'PRO',
        effectivePlanType: 'PRO',
        planName: 'Pro ✦',
        status: 'TRIAL',
        features: [{ featureKey: 'ai_categorization', limit: null }],
        hadTrial: true,
        trialEndsAt: new Date(Date.now() - 1000).toISOString(), // expirado
        daysLeftInTrial: 0,
        isFamilyMember: false,
        familyGroupId: null,
        isFamilyOwner: false,
      });
      (redis.get as jest.Mock).mockResolvedValue(expiredCache);
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());

      const result = await service.hasFeatureAccess(UID, 'ai_categorization');

      expect(redis.del).toHaveBeenCalledWith(`subscription:${UID}`);
      expect(result).toBe(false);
    });

    it('retorna false quando usuário não tem subscription', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.hasFeatureAccess(UID, 'ai_categorization');

      expect(result).toBe(false);
    });
  });

  describe('getFeatureLimit', () => {
    it('retorna 50 para transactions_per_month no plano FREE', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());

      const result = await service.getFeatureLimit(UID, 'transactions_per_month');

      expect(result).toBe(50);
    });

    it('retorna 3 para budgets_active no plano FREE', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());

      const result = await service.getFeatureLimit(UID, 'budgets_active');

      expect(result).toBe(3);
    });

    it('retorna null (ilimitado) para transactions_per_month no trial PRO ativo', async () => {
      const future = new Date(Date.now() + 86400000);
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeTrialSub(future));

      const result = await service.getFeatureLimit(UID, 'transactions_per_month');

      expect(result).toBeNull();
    });

    it('retorna undefined para ai_categorization no FREE (feature não no plano)', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());

      const result = await service.getFeatureLimit(UID, 'ai_categorization');

      expect(result).toBeUndefined();
    });

    it('retorna 50 para transactions_per_month usando fallback quando sem subscription', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.getFeatureLimit(UID, 'transactions_per_month');

      expect(result).toBe(50);
    });
  });

  describe('activateTrial', () => {
    it('ativa trial com sucesso para usuário sem histórico de trial', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: PRO_ID, isActive: true });
      (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

      const result = await service.activateTrial(UID);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.trialEndsAt.getTime()).toBeGreaterThan(Date.now());
        // Trial deve ser de aproximadamente 7 dias
        const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
        expect(result.trialEndsAt.getTime() - Date.now()).toBeGreaterThan(sevenDaysMs - 5000);
      }
      expect(prisma.userSubscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: SubscriptionStatus.TRIAL,
            hadTrial: true,
            planId: PRO_ID,
          }),
        })
      );
    });

    it('rejeita trial se usuário já utilizou o trial antes', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(
        makeFreeSub({ hadTrial: true })
      );

      const result = await service.activateTrial(UID);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/trial já foi utilizado/i);
      }
      expect(prisma.userSubscription.update).not.toHaveBeenCalled();
    });

    it('rejeita trial se subscription não existe', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.activateTrial(UID);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/assinatura não encontrada/i);
      }
    });

    it('rejeita trial se plano PRO não está disponível (isActive: false)', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: PRO_ID, isActive: false });

      const result = await service.activateTrial(UID);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/plano pro não disponível/i);
      }
    });

    it('invalida cache após ativar trial', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: PRO_ID, isActive: true });
      (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});

      await service.activateTrial(UID);

      expect(redis.del).toHaveBeenCalledWith(`subscription:${UID}`);
    });
  });

  describe('inviteFamilyMember', () => {
    const OWNER_ID = 'owner-uuid';
    const INVITEE_ID = 'invitee-uuid';
    const INVITEE_EMAIL = 'membro@example.com';
    const FAMILY_ID = 'family-plan-uuid';

    const familyPlan = {
      id: FAMILY_ID,
      type: PlanType.FAMILY,
      name: 'Família',
      price: 49,
      description: null,
      isActive: true,
      features: [
        { id: 'ff1', planId: FAMILY_ID, featureKey: 'ai_categorization', limit: null, createdAt: new Date() },
        { id: 'ff2', planId: FAMILY_ID, featureKey: 'family_members', limit: 4, createdAt: new Date() },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Info cacheada de dono FAMILY — reutilizada nos testes abaixo
    const ownerInfoString = JSON.stringify({
      planType: 'FAMILY',
      effectivePlanType: 'FAMILY',
      planName: 'Família',
      status: 'ACTIVE',
      features: familyPlan.features.map(f => ({ featureKey: f.featureKey, limit: f.limit })),
      hadTrial: false,
      trialEndsAt: null,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: true,
    });

    it('rejeita convite se dono não tem plano FAMILY', async () => {
      // Dono tem FREE
      (redis.get as jest.Mock).mockResolvedValue(null);
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.inviteFamilyMember(OWNER_ID, INVITEE_EMAIL);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/plano família/i);
      }
    });

    it('rejeita convite se dono tenta se auto-convidar', async () => {
      (redis.get as jest.Mock).mockResolvedValue(ownerInfoString);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: OWNER_ID, email: INVITEE_EMAIL, deletedAt: null });

      const result = await service.inviteFamilyMember(OWNER_ID, INVITEE_EMAIL);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/não pode se convidar/i);
      }
    });

    it('cria grupo familiar quando não existe e convida com sucesso', async () => {
      (redis.get as jest.Mock).mockResolvedValue(ownerInfoString);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: INVITEE_ID, email: INVITEE_EMAIL, deletedAt: null });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null); // sem grupo → deve criar
      (prisma.familyGroup.create as jest.Mock).mockResolvedValue({ id: 'new-group-uuid', ownerId: OWNER_ID, maxMembers: 4 });
      (prisma.familyMember.count as jest.Mock).mockResolvedValue(0);
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.familyMember.create as jest.Mock).mockResolvedValue({ id: 'new-member-uuid' });

      const result = await service.inviteFamilyMember(OWNER_ID, INVITEE_EMAIL);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.memberId).toBe('new-member-uuid');
      }
      expect(prisma.familyGroup.create).toHaveBeenCalledWith({
        data: { ownerId: OWNER_ID, maxMembers: 4 },
      });
    });

    it('rejeita convite quando limite de membros está atingido', async () => {
      (redis.get as jest.Mock).mockResolvedValue(ownerInfoString);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: INVITEE_ID, email: INVITEE_EMAIL, deletedAt: null });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ id: 'group-uuid', ownerId: OWNER_ID, maxMembers: 4 });
      (prisma.familyMember.count as jest.Mock).mockResolvedValue(3); // 3 >= 4 - 1 = 3 → limite atingido

      const result = await service.inviteFamilyMember(OWNER_ID, INVITEE_EMAIL);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/Limite de 4 membros/);
      }
    });

    it('rejeita convite quando invitee já pertence a outro grupo familiar', async () => {
      (redis.get as jest.Mock).mockResolvedValue(ownerInfoString);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: INVITEE_ID, email: INVITEE_EMAIL, deletedAt: null });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ id: 'group-uuid', ownerId: OWNER_ID, maxMembers: 4 });
      (prisma.familyMember.count as jest.Mock).mockResolvedValue(0);
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
        userId: INVITEE_ID,
        familyGroupId: 'outro-grupo-uuid', // grupo diferente do dono
        status: FamilyMemberStatus.ACTIVE,  // status !== REMOVED
      });

      const result = await service.inviteFamilyMember(OWNER_ID, INVITEE_EMAIL);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/já pertence a outro grupo/i);
      }
    });

    it('rejeita convite quando invitee já está no mesmo grupo familiar', async () => {
      (redis.get as jest.Mock).mockResolvedValue(ownerInfoString);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: INVITEE_ID, email: INVITEE_EMAIL, deletedAt: null });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ id: 'group-uuid', ownerId: OWNER_ID, maxMembers: 4 });
      (prisma.familyMember.count as jest.Mock).mockResolvedValue(1);
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
        userId: INVITEE_ID,
        familyGroupId: 'group-uuid', // mesmo grupo do dono
        status: FamilyMemberStatus.ACTIVE,
      });

      const result = await service.inviteFamilyMember(OWNER_ID, INVITEE_EMAIL);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/já está no seu grupo familiar/i);
      }
    });

    it('convida com sucesso quando invitee teve REMOVED em outro grupo', async () => {
      (redis.get as jest.Mock).mockResolvedValue(ownerInfoString);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: INVITEE_ID, email: INVITEE_EMAIL, deletedAt: null });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ id: 'group-uuid', ownerId: OWNER_ID, maxMembers: 4 });
      (prisma.familyMember.count as jest.Mock).mockResolvedValue(0);
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
        userId: INVITEE_ID,
        familyGroupId: 'outro-grupo-uuid', // grupo diferente
        status: FamilyMemberStatus.REMOVED, // foi removido → pode ser convidado novamente
      });
      (prisma.familyMember.create as jest.Mock).mockResolvedValue({ id: 'new-member-uuid' });

      const result = await service.inviteFamilyMember(OWNER_ID, INVITEE_EMAIL);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.memberId).toBe('new-member-uuid');
      }
    });
  });

  describe('acceptFamilyInvite', () => {
    it('aceita convite pendente com sucesso', async () => {
      const memberId = 'member-uuid';
      (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue({
        id: memberId,
        userId: UID,
        status: FamilyMemberStatus.PENDING,
        familyGroupId: 'group-uuid',
      });
      (prisma.familyMember.update as jest.Mock).mockResolvedValue({});

      const result = await service.acceptFamilyInvite(UID, memberId);

      expect(result.success).toBe(true);
      expect(prisma.familyMember.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: FamilyMemberStatus.ACTIVE }),
        })
      );
      expect(redis.del).toHaveBeenCalledWith(`subscription:${UID}`);
    });

    it('rejeita aceite quando convite não existe ou já foi processado', async () => {
      const memberId = 'member-uuid';
      (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.acceptFamilyInvite(UID, memberId);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/convite não encontrado/i);
      }
    });
  });

  describe('getSubscriptionInfo - herança familiar', () => {
    const FAMILY_PLAN_ID = 'family-plan-id';

    const familyOwnerFeatures = [
      { id: 'ff1', planId: FAMILY_PLAN_ID, featureKey: 'advanced_analytics', limit: null, createdAt: new Date() },
      { id: 'ff2', planId: FAMILY_PLAN_ID, featureKey: 'family_members', limit: 4, createdAt: new Date() },
      { id: 'ff3', planId: FAMILY_PLAN_ID, featureKey: 'invoice_parsing', limit: null, createdAt: new Date() },
    ];

    it('herda features do plano FAMILY do dono quando membro está ACTIVE', async () => {
      (redis.get as jest.Mock).mockResolvedValue(null);
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
        userId: UID,
        familyGroupId: 'group-uuid',
        status: FamilyMemberStatus.ACTIVE,
        familyGroup: {
          owner: {
            subscription: {
              plan: {
                type: PlanType.FAMILY,
                features: familyOwnerFeatures,
              },
            },
          },
        },
      });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null); // não é dono

      const info = await service.getSubscriptionInfo(UID);

      expect(info.effectivePlanType).toBe(PlanType.FAMILY);
      expect(info.isFamilyMember).toBe(true);
      expect(info.familyGroupId).toBe('group-uuid');
      // family_members não deve aparecer nas features do membro (filtrado)
      expect(info.features.some(f => f.featureKey === 'family_members')).toBe(false);
      expect(info.features.some(f => f.featureKey === 'advanced_analytics')).toBe(true);
      expect(info.features.some(f => f.featureKey === 'invoice_parsing')).toBe(true);
    });

    it('não herda features quando membro está PENDING (não ACTIVE)', async () => {
      (redis.get as jest.Mock).mockResolvedValue(null);
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(makeFreeSub());
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
        userId: UID,
        familyGroupId: 'group-uuid',
        status: FamilyMemberStatus.PENDING, // PENDING → não herda
        familyGroup: {
          owner: {
            subscription: {
              plan: {
                type: PlanType.FAMILY,
                features: familyOwnerFeatures,
              },
            },
          },
        },
      });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

      const info = await service.getSubscriptionInfo(UID);

      expect(info.effectivePlanType).toBe(PlanType.FREE);
      expect(info.isFamilyMember).toBe(false);
    });
  });

  describe('removeFamilyMember', () => {
    it('remove membro com sucesso quando dono tem o grupo', async () => {
      const memberId = 'member-uuid';
      const memberUserId = 'member-user-uuid';
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({
        id: 'group-uuid',
        ownerId: UID,
        maxMembers: 4,
      });
      (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue({
        id: memberId,
        userId: memberUserId,
        status: FamilyMemberStatus.ACTIVE,
        familyGroupId: 'group-uuid',
      });
      (prisma.familyMember.update as jest.Mock).mockResolvedValue({});

      const result = await service.removeFamilyMember(UID, memberId);

      expect(result.success).toBe(true);
      expect(prisma.familyMember.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: FamilyMemberStatus.REMOVED },
        })
      );
      // Invalida cache do membro removido
      expect(redis.del).toHaveBeenCalledWith(`subscription:${memberUserId}`);
    });

    it('rejeita remoção quando dono não tem grupo familiar', async () => {
      const memberId = 'member-uuid';
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.removeFamilyMember(UID, memberId);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/grupo familiar não encontrado/i);
      }
    });

    it('rejeita remoção quando membro não pertence ao grupo do dono', async () => {
      const memberId = 'member-uuid';
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({
        id: 'group-uuid',
        ownerId: UID,
        maxMembers: 4,
      });
      (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.removeFamilyMember(UID, memberId);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toMatch(/membro não encontrado/i);
      }
    });
  });
});
