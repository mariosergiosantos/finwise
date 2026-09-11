import { PlanType } from '@prisma/client';
import { prisma } from '../../lib/prisma';

type MarketingFeature = { text: string; included: boolean };

function serializePlan(plan: {
  id: string;
  name: string;
  type: PlanType;
  price: unknown;
  description: string | null;
  isActive: boolean;
  summary: string | null;
  period: string;
  ctaLabel: string | null;
  popular: boolean;
  highlights: string[];
  marketingFeatures: unknown;
  createdAt: Date;
  updatedAt: Date;
  features: Array<{
    featureId: string;
    limit: number | null;
    feature: { key: string; label: string; type: 'BOOLEAN' | 'LIMIT'; unit: string | null };
  }>;
}) {
  return {
    id: plan.id,
    name: plan.name,
    type: plan.type,
    price: Number(plan.price),
    description: plan.description,
    isActive: plan.isActive,
    summary: plan.summary,
    period: plan.period,
    ctaLabel: plan.ctaLabel,
    popular: plan.popular,
    highlights: plan.highlights ?? [],
    marketingFeatures: (Array.isArray(plan.marketingFeatures) ? plan.marketingFeatures : []) as MarketingFeature[],
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
    features: plan.features.map((pf) => ({
      featureId: pf.featureId,
      key: pf.feature.key,
      label: pf.feature.label,
      type: pf.feature.type,
      unit: pf.feature.unit,
      limit: pf.limit ?? null,
    })),
  };
}

export class InternalAdminPlansService {
  async listPlans() {
    const plans = await prisma.plan.findMany({
      include: { features: { include: { feature: true } } },
      orderBy: { price: 'asc' },
    });

    return plans.map(serializePlan);
  }

  async getPlanById(id: string) {
    const plan = await prisma.plan.findUnique({
      where: { id },
      include: { features: { include: { feature: true } } },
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
    summary?: string;
    period?: string;
    ctaLabel?: string;
    popular?: boolean;
    highlights?: string[];
    marketingFeatures?: MarketingFeature[];
  }) {
    const plan = await prisma.plan.create({
      data: {
        name: data.name,
        type: data.type,
        price: data.price,
        description: data.description ?? null,
        isActive: data.isActive ?? true,
        summary: data.summary ?? null,
        ...(data.period !== undefined && { period: data.period }),
        ctaLabel: data.ctaLabel ?? null,
        popular: data.popular ?? false,
        highlights: data.highlights ?? [],
        marketingFeatures: data.marketingFeatures ?? [],
      },
      include: { features: { include: { feature: true } } },
    });

    return serializePlan(plan);
  }

  async updatePlan(id: string, data: {
    name?: string;
    price?: number;
    description?: string;
    summary?: string;
    period?: string;
    ctaLabel?: string;
    popular?: boolean;
    highlights?: string[];
    marketingFeatures?: MarketingFeature[];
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
        ...(data.summary !== undefined && { summary: data.summary }),
        ...(data.period !== undefined && { period: data.period }),
        ...(data.ctaLabel !== undefined && { ctaLabel: data.ctaLabel }),
        ...(data.popular !== undefined && { popular: data.popular }),
        ...(data.highlights !== undefined && { highlights: data.highlights }),
        ...(data.marketingFeatures !== undefined && { marketingFeatures: data.marketingFeatures }),
      },
      include: { features: { include: { feature: true } } },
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
      include: { features: { include: { feature: true } } },
    });

    return serializePlan(plan);
  }

  async replacePlanFeatures(id: string, features: Array<{ featureId: string; limit?: number | null }>) {
    const existing = await prisma.plan.findUnique({ where: { id } });

    if (!existing) {
      throw Object.assign(new Error('Plano não encontrado.'), { statusCode: 404 });
    }

    const plan = await prisma.$transaction(async (tx) => {
      await tx.planFeature.deleteMany({ where: { planId: id } });

      await tx.planFeature.createMany({
        data: features.map((f) => ({
          planId: id,
          featureId: f.featureId,
          limit: f.limit ?? null,
        })),
      });

      const updated = await tx.plan.findUnique({
        where: { id },
        include: { features: { include: { feature: true } } },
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
