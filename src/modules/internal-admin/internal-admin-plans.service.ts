import { PlanType } from '@prisma/client';
import { prisma } from '../../lib/prisma';

function serializePlan(plan: {
  id: string;
  name: string;
  type: PlanType;
  price: unknown;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  features: Array<{ id: string; featureKey: string; limit: number | null }>;
}) {
  return {
    id: plan.id,
    name: plan.name,
    type: plan.type,
    price: Number(plan.price),
    description: plan.description,
    isActive: plan.isActive,
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
    features: plan.features.map((f) => ({
      id: f.id,
      featureKey: f.featureKey,
      limit: f.limit ?? null,
    })),
  };
}

export class InternalAdminPlansService {
  async listPlans() {
    const plans = await prisma.plan.findMany({
      include: { features: true },
      orderBy: { price: 'asc' },
    });

    return plans.map(serializePlan);
  }

  async getPlanById(id: string) {
    const plan = await prisma.plan.findUnique({
      where: { id },
      include: { features: true },
    });

    if (!plan) {
      throw Object.assign(new Error('Plano não encontrado.'), { statusCode: 404 });
    }

    return serializePlan(plan);
  }

  async createPlan(data: {
    name: string;
    type: PlanType;
    price: number;
    description?: string;
    isActive?: boolean;
  }) {
    const plan = await prisma.plan.create({
      data: {
        name: data.name,
        type: data.type,
        price: data.price,
        description: data.description ?? null,
        isActive: data.isActive ?? true,
      },
      include: { features: true },
    });

    return serializePlan(plan);
  }

  async updatePlan(id: string, data: {
    name?: string;
    price?: number;
    description?: string;
  }) {
    const existing = await prisma.plan.findUnique({ where: { id } });

    if (!existing) {
      throw Object.assign(new Error('Plano não encontrado.'), { statusCode: 404 });
    }

    const plan = await prisma.plan.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.price !== undefined && { price: data.price }),
        ...(data.description !== undefined && { description: data.description }),
      },
      include: { features: true },
    });

    return serializePlan(plan);
  }

  async updatePlanStatus(id: string, isActive: boolean) {
    const existing = await prisma.plan.findUnique({ where: { id } });

    if (!existing) {
      throw Object.assign(new Error('Plano não encontrado.'), { statusCode: 404 });
    }

    const plan = await prisma.plan.update({
      where: { id },
      data: { isActive },
      include: { features: true },
    });

    return serializePlan(plan);
  }

  async replacePlanFeatures(id: string, features: Array<{ featureKey: string; limit?: number }>) {
    const existing = await prisma.plan.findUnique({ where: { id } });

    if (!existing) {
      throw Object.assign(new Error('Plano não encontrado.'), { statusCode: 404 });
    }

    const plan = await prisma.$transaction(async (tx) => {
      await tx.planFeature.deleteMany({ where: { planId: id } });

      await tx.planFeature.createMany({
        data: features.map((f) => ({
          planId: id,
          featureKey: f.featureKey,
          limit: f.limit ?? null,
        })),
      });

      const updated = await tx.plan.findUnique({
        where: { id },
        include: { features: true },
      });

      if (!updated) {
        throw Object.assign(new Error('Plano não encontrado.'), { statusCode: 404 });
      }

      return updated;
    });

    return serializePlan(plan);
  }
}

export const internalAdminPlansService = new InternalAdminPlansService();
