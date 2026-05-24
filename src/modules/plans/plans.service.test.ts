import { PlansService } from './plans.service';
import { billingPrisma } from '../../lib/billing-prisma';
import { logAdminAction } from '../../lib/audit';

jest.mock('../../lib/billing-prisma', () => ({
  billingPrisma: {
    plan: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    planFeature: {
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/audit', () => ({
  logAdminAction: jest.fn(),
}));

const mockPlan = {
  id: 'plan-uuid-1',
  name: 'PRO',
  type: 'PRO' as const,
  price: 29.9,
  description: 'Plano profissional',
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  features: [],
};

describe('PlansService', () => {
  const service = new PlansService();
  const adminId = 'admin-uuid-1';

  beforeEach(() => jest.clearAllMocks());

  describe('listPlans', () => {
    it('retorna lista de planos com features', async () => {
      (billingPrisma.plan.findMany as jest.Mock).mockResolvedValue([mockPlan]);
      const result = await service.listPlans();
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('PRO');
    });
  });

  describe('getPlan', () => {
    it('retorna o plano quando existe', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue(mockPlan);
      const result = await service.getPlan(mockPlan.id);
      expect(result.id).toBe(mockPlan.id);
    });

    it('lança 404 quando plano não existe', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(service.getPlan('id-inexistente')).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('createPlan', () => {
    it('cria plano e registra audit log', async () => {
      (billingPrisma.plan.create as jest.Mock).mockResolvedValue(mockPlan);

      const result = await service.createPlan(
        { name: 'PRO', type: 'PRO', price: 29.9, isActive: true },
        adminId,
        '127.0.0.1',
      );

      expect(result.id).toBe(mockPlan.id);
      expect(logAdminAction).toHaveBeenCalledWith(
        expect.objectContaining({
          adminId,
          action: 'plan.created',
          targetType: 'Plan',
        }),
      );
    });
  });

  describe('updatePlan', () => {
    it('atualiza plano e registra audit log', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue(mockPlan);
      (billingPrisma.plan.update as jest.Mock).mockResolvedValue({ ...mockPlan, name: 'PRO Plus' });

      const result = await service.updatePlan(mockPlan.id, { name: 'PRO Plus' }, adminId);

      expect(result.name).toBe('PRO Plus');
      expect(logAdminAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'plan.updated' }),
      );
    });
  });

  describe('updatePlanStatus', () => {
    it('desativa plano e registra plan.deactivated', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue(mockPlan);
      (billingPrisma.plan.update as jest.Mock).mockResolvedValue({ ...mockPlan, isActive: false });

      await service.updatePlanStatus(mockPlan.id, { isActive: false }, adminId);

      expect(logAdminAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'plan.deactivated' }),
      );
    });

    it('ativa plano e registra plan.activated', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue({ ...mockPlan, isActive: false });
      (billingPrisma.plan.update as jest.Mock).mockResolvedValue({ ...mockPlan, isActive: true });

      await service.updatePlanStatus(mockPlan.id, { isActive: true }, adminId);

      expect(logAdminAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'plan.activated' }),
      );
    });
  });

  describe('replacePlanFeatures', () => {
    it('substitui features atomicamente e registra audit log', async () => {
      (billingPrisma.plan.findUnique as jest.Mock).mockResolvedValue(mockPlan);
      const updatedPlan = {
        ...mockPlan,
        features: [{ id: 'f1', planId: mockPlan.id, featureKey: 'ai_categorization', limit: null, createdAt: new Date() }],
      };
      (billingPrisma.$transaction as jest.Mock).mockResolvedValue([null, updatedPlan]);

      const result = await service.replacePlanFeatures(
        mockPlan.id,
        { features: [{ featureKey: 'ai_categorization', limit: null }] },
        adminId,
      );

      expect(result.features).toHaveLength(1);
      expect(logAdminAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'plan.features_replaced' }),
      );
    });
  });
});
