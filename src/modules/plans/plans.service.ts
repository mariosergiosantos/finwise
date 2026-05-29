import { billingClient } from '../../lib/billing-client';
import { logAdminAction } from '../../lib/audit';
import {
  CreatePlanInput,
  UpdatePlanInput,
  UpdatePlanStatusInput,
  PlanFeaturesInput,
} from './plans.schema';

export class PlansService {
  async listPlans(admin: { id: string; role: string }) {
    return billingClient.listPlans(admin);
  }

  async getPlan(id: string, admin: { id: string; role: string }) {
    return billingClient.getPlan(id, admin);
  }

  async createPlan(data: CreatePlanInput, admin: { id: string; role: string }, ipAddress?: string) {
    const plan = await billingClient.createPlan(data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'plan.created',
      targetType: 'Plan',
      targetId: plan.id,
      payload: { name: plan.name, type: plan.type, price: plan.price },
      ipAddress,
    });

    return plan;
  }

  async updatePlan(id: string, data: UpdatePlanInput, admin: { id: string; role: string }, ipAddress?: string) {
    const plan = await billingClient.updatePlan(id, data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'plan.updated',
      targetType: 'Plan',
      targetId: id,
      payload: data as Record<string, unknown>,
      ipAddress,
    });

    return plan;
  }

  async updatePlanStatus(id: string, data: UpdatePlanStatusInput, admin: { id: string; role: string }, ipAddress?: string) {
    const plan = await billingClient.updatePlanStatus(id, data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: data.isActive ? 'plan.activated' : 'plan.deactivated',
      targetType: 'Plan',
      targetId: id,
      payload: { isActive: data.isActive },
      ipAddress,
    });

    return plan;
  }

  async replacePlanFeatures(id: string, data: PlanFeaturesInput, admin: { id: string; role: string }, ipAddress?: string) {
    const plan = await billingClient.replacePlanFeatures(id, data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'plan.features_replaced',
      targetType: 'Plan',
      targetId: id,
      payload: { features: data.features },
      ipAddress,
    });

    return plan;
  }
}

export const plansService = new PlansService();
