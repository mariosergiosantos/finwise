import 'dotenv/config';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, PlanType } from '@prisma/client';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('Seeding plans...');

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
      isActive: true,
    },
  });
  console.log(`FREE plan: ${freePlan.id}`);

  const proPlan = await prisma.plan.upsert({
    where: { type: PlanType.PRO },
    create: {
      name: 'Pro',
      type: PlanType.PRO,
      price: 29,
      description: 'Controle completo com IA, importa\u00E7\u00F5es ilimitadas e an\u00E1lises avan\u00E7adas.',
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
      name: 'Pro',
      price: 29,
      description: 'Controle completo com IA, importa\u00E7\u00F5es ilimitadas e an\u00E1lises avan\u00E7adas.',
      isActive: true,
    },
  });
  console.log(`PRO plan: ${proPlan.id}`);

  const familyPlan = await prisma.plan.upsert({
    where: { type: PlanType.FAMILY },
    create: {
      name: 'Fam\u00EDlia',
      type: PlanType.FAMILY,
      price: 49,
      description: 'Tudo do Pro para at\u00E9 4 membros da fam\u00EDlia.',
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
      name: 'Fam\u00EDlia',
      price: 49,
      description: 'Tudo do Pro para at\u00E9 4 membros da fam\u00EDlia.',
      isActive: true,
    },
  });
  console.log(`FAMILY plan: ${familyPlan.id}`);

  console.log('Seed complete.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });