import { PrismaClient, PlanType } from '@prisma/client';

const prisma = new PrismaClient();

async function upsertPlan(params: {
  type: PlanType;
  name: string;
  price: number;
  description: string;
  features: Array<{ featureKey: string; limit: number | null }>;
}) {
  const plan = await prisma.plan.upsert({
    where: { type: params.type },
    update: {
      name: params.name,
      price: params.price,
      description: params.description,
      isActive: true,
    },
    create: {
      type: params.type,
      name: params.name,
      price: params.price,
      description: params.description,
      isActive: true,
    },
  });

  await prisma.planFeature.deleteMany({ where: { planId: plan.id } });
  await prisma.planFeature.createMany({
    data: params.features.map((feature) => ({
      planId: plan.id,
      featureKey: feature.featureKey,
      limit: feature.limit,
    })),
  });
}

async function main() {
  await upsertPlan({
    type: PlanType.FREE,
    name: 'Gratuito',
    price: 0,
    description: 'Plano inicial com limites essenciais para começar.',
    features: [
      { featureKey: 'transactions_per_month', limit: 50 },
      { featureKey: 'budgets_active', limit: 3 },
    ],
  });

  await upsertPlan({
    type: PlanType.PRO,
    name: 'Pro',
    price: 29.9,
    description: 'Plano individual com recursos ilimitados e IA.',
    features: [
      { featureKey: 'transactions_per_month', limit: null },
      { featureKey: 'budgets_active', limit: null },
      { featureKey: 'ai_categorization', limit: null },
      { featureKey: 'invoice_parsing', limit: null },
      { featureKey: 'advanced_analytics', limit: null },
    ],
  });

  await upsertPlan({
    type: PlanType.FAMILY,
    name: 'Família',
    price: 49.9,
    description: 'Plano compartilhado com recursos premium e grupo familiar.',
    features: [
      { featureKey: 'transactions_per_month', limit: null },
      { featureKey: 'budgets_active', limit: null },
      { featureKey: 'ai_categorization', limit: null },
      { featureKey: 'invoice_parsing', limit: null },
      { featureKey: 'advanced_analytics', limit: null },
      { featureKey: 'family_members', limit: 4 },
    ],
  });
}

main()
  .catch(async (error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
