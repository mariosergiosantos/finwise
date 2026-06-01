jest.mock('../../lib/billing-client', () => ({
  billingClient: {
    listPlans: jest.fn(),
    getPlan: jest.fn(),
    createPlan: jest.fn(),
    updatePlan: jest.fn(),
    updatePlanStatus: jest.fn(),
    replacePlanFeatures: jest.fn(),
  },
}));

jest.mock('../../lib/audit', () => ({
  logAdminAction: jest.fn(),
}));

import { billingClient } from '../../lib/billing-client';
import { logAdminAction } from '../../lib/audit';
import { PlansService } from './plans.service';

const service = new PlansService();
const client = billingClient as jest.Mocked<typeof billingClient>;
const admin = { id: 'admin-uuid', role: 'SUPERADMIN' };

const mockPlan = {
  id: 'plan-uuid-1',
  name: 'PRO',
  type: 'PRO',
  price: 29.9,
  description: 'Plano profissional',
  isActive: true,
  features: [{ featureId: 'f0000000-0000-4000-8000-000000000001', key: 'transactions_per_month', label: 'Transações por mês', type: 'LIMIT' as const, unit: 'transações/mês', limit: null }],
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

beforeEach(() => jest.clearAllMocks());

describe('PlansService.listPlans', () => {
  it('retorna lista de planos via billing-client', async () => {
    client.listPlans.mockResolvedValue([mockPlan]);
    const result = await service.listPlans(admin);
    expect(result).toEqual([mockPlan]);
    expect(client.listPlans).toHaveBeenCalledWith(admin);
  });
});

describe('PlansService.getPlan', () => {
  it('retorna plano existente', async () => {
    client.getPlan.mockResolvedValue(mockPlan);
    const result = await service.getPlan('plan-uuid-1', admin);
    expect(result).toEqual(mockPlan);
  });

  it('propaga 404 do billing-client', async () => {
    client.getPlan.mockRejectedValue(Object.assign(new Error('Plano não encontrado'), { statusCode: 404 }));
    await expect(service.getPlan('missing', admin)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('PlansService.createPlan', () => {
  it('cria plano e registra audit log', async () => {
    client.createPlan.mockResolvedValue(mockPlan);
    const result = await service.createPlan({ name: 'PRO', type: 'PRO', price: 29.9, isActive: true }, admin);
    expect(result).toEqual(mockPlan);
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'plan.created', targetId: mockPlan.id }),
    );
  });
});

describe('PlansService.updatePlan', () => {
  it('atualiza plano e registra audit log', async () => {
    client.updatePlan.mockResolvedValue({ ...mockPlan, price: 39.9 });
    await service.updatePlan('plan-uuid-1', { price: 39.9 }, admin);
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'plan.updated', targetId: 'plan-uuid-1' }),
    );
  });
});

describe('PlansService.updatePlanStatus', () => {
  it('ativa plano e registra audit log', async () => {
    client.updatePlanStatus.mockResolvedValue({ ...mockPlan, isActive: true });
    await service.updatePlanStatus('plan-uuid-1', { isActive: true }, admin);
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'plan.activated' }),
    );
  });

  it('desativa plano e registra audit log', async () => {
    client.updatePlanStatus.mockResolvedValue({ ...mockPlan, isActive: false });
    await service.updatePlanStatus('plan-uuid-1', { isActive: false }, admin);
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'plan.deactivated' }),
    );
  });
});

describe('PlansService.replacePlanFeatures', () => {
  it('substitui features e registra audit log', async () => {
    const planWithFeatures = { ...mockPlan, features: [{ featureId: 'f0000000-0000-4000-8000-000000000003', key: 'ai_categorization', label: 'IA', type: 'BOOLEAN' as const, unit: null, limit: 5 }] };
    client.replacePlanFeatures.mockResolvedValue(planWithFeatures);
    await service.replacePlanFeatures('plan-uuid-1', { features: [{ featureId: 'f0000000-0000-4000-8000-000000000003', limit: 5 }] }, admin);
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'plan.features_replaced' }),
    );
  });
});
