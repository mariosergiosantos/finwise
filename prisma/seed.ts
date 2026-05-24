import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, PlanType } from '@prisma/client';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('🌱 Seeding plans...');

  // ── FREE — R$ 0/mês ─────────────────────────────────────────────────────────
  const freePlan = await prisma.plan.upsert({
    where: { type: PlanType.FREE },
    create: {
      name: 'Gratuito',
      type: PlanType.FREE,
      price: 0,
      description: 'Controle financeiro essencial sem custo.',
      isActive: true,
      features: {
        create: [
          { featureKey: 'transactions_per_month', limit: 50 },
          { featureKey: 'budgets_active', limit: 3 },
        ],
      },
    },
    update: {
      name: 'Gratuito',
      price: 0,
      description: 'Controle financeiro essencial sem custo.',
    },
  });
  console.log(`✅ FREE plan: ${freePlan.id}`);

  // ── PRO — R$ 29/mês ─────────────────────────────────────────────────────────
  const proPlan = await prisma.plan.upsert({
    where: { type: PlanType.PRO },
    create: {
      name: 'Pro ✦',
      type: PlanType.PRO,
      price: 29,
      description: 'Controle completo com IA, importações ilimitadas e análises avançadas.',
      isActive: true,
      features: {
        create: [
          { featureKey: 'transactions_per_month', limit: null },
          { featureKey: 'budgets_active', limit: null },
          { featureKey: 'ai_categorization', limit: null },
          { featureKey: 'invoice_parsing', limit: null },
          { featureKey: 'advanced_analytics', limit: null },
        ],
      },
    },
    update: {
      name: 'Pro ✦',
      price: 29,
      description: 'Controle completo com IA, importações ilimitadas e análises avançadas.',
    },
  });
  console.log(`✅ PRO plan: ${proPlan.id}`);

  // ── FAMILY — R$ 49/mês ──────────────────────────────────────────────────────
  const familyPlan = await prisma.plan.upsert({
    where: { type: PlanType.FAMILY },
    create: {
      name: 'Família',
      type: PlanType.FAMILY,
      price: 49,
      description: 'Tudo do Pro para até 4 membros da família.',
      isActive: true,
      features: {
        create: [
          { featureKey: 'transactions_per_month', limit: null },
          { featureKey: 'budgets_active', limit: null },
          { featureKey: 'ai_categorization', limit: null },
          { featureKey: 'invoice_parsing', limit: null },
          { featureKey: 'advanced_analytics', limit: null },
          { featureKey: 'family_members', limit: 4 },
        ],
      },
    },
    update: {
      name: 'Família',
      price: 49,
      description: 'Tudo do Pro para até 4 membros da família.',
    },
  });
  console.log(`✅ FAMILY plan: ${familyPlan.id}`);

  console.log('🌱 Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
