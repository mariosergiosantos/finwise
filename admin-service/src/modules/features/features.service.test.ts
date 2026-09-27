jest.mock('../../lib/billing-client', () => ({
  billingClient: {
    listFeatures: jest.fn(),
    createFeature: jest.fn(),
    updateFeature: jest.fn(),
    deleteFeature: jest.fn(),
  },
}));

jest.mock('../../lib/audit', () => ({
  logAdminAction: jest.fn(),
}));

import { billingClient } from '../../lib/billing-client';
import { logAdminAction } from '../../lib/audit';
import { FeaturesService } from './features.service';

const service = new FeaturesService();
const client = billingClient as jest.Mocked<typeof billingClient>;
const admin = { id: 'admin-uuid', role: 'SUPERADMIN' };

const mockFeature = {
  id: 'feature-uuid-1',
  key: 'ai_categorization',
  label: 'Categorização por IA',
  description: null,
  type: 'BOOLEAN' as const,
  unit: null,
  sortOrder: 0,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

beforeEach(() => jest.clearAllMocks());

describe('FeaturesService.list', () => {
  it('retorna lista de features via billing-client', async () => {
    client.listFeatures.mockResolvedValue([mockFeature]);
    const result = await service.list(admin);
    expect(result).toEqual([mockFeature]);
    expect(client.listFeatures).toHaveBeenCalledWith(admin);
  });
});

describe('FeaturesService.create', () => {
  it('cria feature e registra audit log', async () => {
    client.createFeature.mockResolvedValue(mockFeature);
    const result = await service.create(
      { key: 'ai_categorization', label: 'Categorização por IA', type: 'BOOLEAN' },
      admin,
      '127.0.0.1',
    );
    expect(result).toEqual(mockFeature);
    expect(client.createFeature).toHaveBeenCalledWith(
      { key: 'ai_categorization', label: 'Categorização por IA', type: 'BOOLEAN' },
      admin,
    );
    expect(logAdminAction).toHaveBeenCalledWith({
      adminId: admin.id,
      action: 'feature.created',
      targetType: 'Feature',
      targetId: mockFeature.id,
      payload: { key: mockFeature.key },
      ipAddress: '127.0.0.1',
    });
  });
});

describe('FeaturesService.update', () => {
  it('atualiza feature e registra audit log', async () => {
    const updated = { ...mockFeature, label: 'IA de categorização' };
    client.updateFeature.mockResolvedValue(updated);
    const result = await service.update('feature-uuid-1', { label: 'IA de categorização' }, admin, '127.0.0.1');
    expect(result).toEqual(updated);
    expect(client.updateFeature).toHaveBeenCalledWith(
      'feature-uuid-1',
      { label: 'IA de categorização' },
      admin,
    );
    expect(logAdminAction).toHaveBeenCalledWith({
      adminId: admin.id,
      action: 'feature.updated',
      targetType: 'Feature',
      targetId: 'feature-uuid-1',
      payload: { label: 'IA de categorização' },
      ipAddress: '127.0.0.1',
    });
  });

  it('propaga erro do billing-client', async () => {
    client.updateFeature.mockRejectedValue(Object.assign(new Error('Feature não encontrada'), { statusCode: 404 }));
    await expect(service.update('missing', { label: 'x' }, admin)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('FeaturesService.remove', () => {
  it('remove feature e registra audit log', async () => {
    client.deleteFeature.mockResolvedValue(undefined);
    await service.remove('feature-uuid-1', admin, '127.0.0.1');
    expect(client.deleteFeature).toHaveBeenCalledWith('feature-uuid-1', admin);
    expect(logAdminAction).toHaveBeenCalledWith({
      adminId: admin.id,
      action: 'feature.deleted',
      targetType: 'Feature',
      targetId: 'feature-uuid-1',
      ipAddress: '127.0.0.1',
    });
  });
});
