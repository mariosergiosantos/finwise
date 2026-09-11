import { billingClient } from '../../lib/billing-client';
import { logAdminAction } from '../../lib/audit';
import { CreateFeatureInput, UpdateFeatureInput } from './features.schema';

export class FeaturesService {
  async list(admin: { id: string; role: string }) {
    return billingClient.listFeatures(admin);
  }

  async create(data: CreateFeatureInput, admin: { id: string; role: string }, ipAddress?: string) {
    const feature = await billingClient.createFeature(data, admin);
    await logAdminAction({
      adminId: admin.id, action: 'feature.created', targetType: 'Feature',
      targetId: feature.id, payload: { key: feature.key }, ipAddress,
    });
    return feature;
  }

  async update(id: string, data: UpdateFeatureInput, admin: { id: string; role: string }, ipAddress?: string) {
    const feature = await billingClient.updateFeature(id, data, admin);
    await logAdminAction({
      adminId: admin.id, action: 'feature.updated', targetType: 'Feature',
      targetId: id, payload: data as Record<string, unknown>, ipAddress,
    });
    return feature;
  }

  async remove(id: string, admin: { id: string; role: string }, ipAddress?: string) {
    await billingClient.deleteFeature(id, admin);
    await logAdminAction({
      adminId: admin.id, action: 'feature.deleted', targetType: 'Feature',
      targetId: id, ipAddress,
    });
  }
}

export const featuresService = new FeaturesService();
