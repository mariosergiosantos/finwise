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
const admin = { id: 'admin-1', role: 'SUPERADMIN' };

beforeEach(() => jest.clearAllMocks());

describe('FeaturesService.list', () => {
  it('delega ao billingClient.listFeatures', async () => {
    const features = [{ id: 'f1', key: 'transactions_per_month' }];
    (billingClient.listFeatures as jest.Mock).mockResolvedValue(features);

    const result = await service.list(admin);

    expect(billingClient.listFeatures).toHaveBeenCalledWith(admin);
    expect(result).toEqual(features);
  });
});

describe('FeaturesService.create', () => {
  it('cria a feature via billingClient e registra auditoria', async () => {
    const feature = { id: 'f1', key: 'transactions_per_month' };
    (billingClient.createFeature as jest.Mock).mockResolvedValue(feature);
    const data = { key: 'transactions_per_month', label: 'Transações', type: 'LIMIT' as const };

    const result = await service.create(data, admin, '127.0.0.1');

    expect(billingClient.createFeature).toHaveBeenCalledWith(data, admin);
    expect(logAdminAction).toHaveBeenCalledWith({
      adminId: admin.id,
      action: 'feature.created',
      targetType: 'Feature',
      targetId: feature.id,
      payload: { key: feature.key },
      ipAddress: '127.0.0.1',
    });
    expect(result).toEqual(feature);
  });
});

describe('FeaturesService.update', () => {
  it('atualiza a feature via billingClient e registra auditoria', async () => {
    const feature = { id: 'f1', key: 'transactions_per_month' };
    (billingClient.updateFeature as jest.Mock).mockResolvedValue(feature);
    const data = { label: 'Novo rótulo' };

    const result = await service.update('f1', data, admin, '127.0.0.1');

    expect(billingClient.updateFeature).toHaveBeenCalledWith('f1', data, admin);
    expect(logAdminAction).toHaveBeenCalledWith({
      adminId: admin.id,
      action: 'feature.updated',
      targetType: 'Feature',
      targetId: 'f1',
      payload: data,
      ipAddress: '127.0.0.1',
    });
    expect(result).toEqual(feature);
  });
});

describe('FeaturesService.remove', () => {
  it('remove a feature via billingClient e registra auditoria', async () => {
    (billingClient.deleteFeature as jest.Mock).mockResolvedValue(undefined);

    await service.remove('f1', admin, '127.0.0.1');

    expect(billingClient.deleteFeature).toHaveBeenCalledWith('f1', admin);
    expect(logAdminAction).toHaveBeenCalledWith({
      adminId: admin.id,
      action: 'feature.deleted',
      targetType: 'Feature',
      targetId: 'f1',
      ipAddress: '127.0.0.1',
    });
  });
});
