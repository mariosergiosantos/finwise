import { billingPrisma } from '../../lib/billing-prisma';
import { logAdminAction } from '../../lib/audit';
import {
  CreatePlanInput,
  UpdatePlanInput,
  UpdatePlanStatusInput,
  PlanFeaturesInput,
} from './plans.schema';

export class PlansService {
  async listPlans() {
    return billingPrisma.plan.findMany({
      include: { features: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getPlan(id: string) {
    const plan = await billingPrisma.plan.findUnique({
      where: { id },
      include: { features: true },
    });

    if (!plan) {
      throw Object.assign(new Error('Plano não encontrado'), { statusCode: 404 });
    }

    return plan;
  }

  async createPlan(data: CreatePlanInput, adminId: string, ipAddress?: string) {
    const plan = await billingPrisma.plan.create({
      data: {
        name: data.name,
        type: data.type,
        price: data.price,
        description: data.description,
        isActive: data.isActive,
      },
      include: { features: true },
    });

    await logAdminAction({
      adminId,
      action: 'plan.created',
      targetType: 'Plan',
      targetId: plan.id,
      payload: { name: plan.name, type: plan.type, price: Number(plan.price) },
      ipAddress,
    });

    return plan;
  }

  async updatePlan(id: string, data: UpdatePlanInput, adminId: string, ipAddress?: string) {
    await this.getPlan(id);

    const updated = await billingPrisma.plan.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.price !== undefined && { price: data.price }),
        ...(data.description !== undefined && { description: data.description }),
      },
      include: { features: true },
    });

    await logAdminAction({
      adminId,
      action: 'plan.updated',
      targetType: 'Plan',
      targetId: id,
      payload: data as Record<string, unknown>,
      ipAddress,
    });

    return updated;
  }

  async updatePlanStatus(id: string, data: UpdatePlanStatusInput, adminId: string, ipAddress?: string) {
    await this.getPlan(id);

    const updated = await billingPrisma.plan.update({
      where: { id },
      data: { isActive: data.isActive },
      include: { features: true },
    });

    await logAdminAction({
      adminId,
      action: data.isActive ? 'plan.activated' : 'plan.deactivated',
      targetType: 'Plan',
      targetId: id,
      payload: { isActive: data.isActive },
      ipAddress,
    });

    return updated;
  }

  async replacePlanFeatures(id: string, data: PlanFeaturesInput, adminId: string, ipAddress?: string) {
    await this.getPlan(id);

    // Substituição atômica: deleta todas as features do plano e recria
    const [, plan] = await billingPrisma.$transaction([
      billingPrisma.planFeature.deleteMany({ where: { planId: id } }),
      billingPrisma.plan.update({
        where: { id },
        data: {
          features: {
            createMany: {
              data: data.features.map((f) => ({
                featureKey: f.featureKey,
                limit: f.limit ?? null,
              })),
            },
          },
        },
        include: { features: true },
      }),
    ]);

    await logAdminAction({
      adminId,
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
