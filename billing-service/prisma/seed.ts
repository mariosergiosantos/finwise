import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, PlanType, Prisma } from '@prisma/client';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

type MarketingFeature = { text: string; included: boolean };

const FEATURE_CATALOG = [
  { id: 'f0000000-0000-4000-8000-000000000001', key: 'transactions_per_month', label: 'Transações por mês', type: 'LIMIT' as const, unit: 'transações/mês', sortOrder: 1 },
  { id: 'f0000000-0000-4000-8000-000000000002', key: 'budgets_active', label: 'Orçamentos ativos', type: 'LIMIT' as const, unit: 'orçamentos', sortOrder: 2 },
  { id: 'f0000000-0000-4000-8000-000000000003', key: 'ai_categorization', label: 'Categorização e insights com IA', type: 'BOOLEAN' as const, unit: null, sortOrder: 3 },
  { id: 'f0000000-0000-4000-8000-000000000004', key: 'invoice_parsing', label: 'Importação de PDF/CSV', type: 'BOOLEAN' as const, unit: null, sortOrder: 4 },
  { id: 'f0000000-0000-4000-8000-000000000005', key: 'advanced_analytics', label: 'Análises avançadas (50-30-20)', type: 'BOOLEAN' as const, unit: null, sortOrder: 5 },
  { id: 'f0000000-0000-4000-8000-000000000006', key: 'family_members', label: 'Membros da família', type: 'LIMIT' as const, unit: 'membros', sortOrder: 6 },
  { id: 'f0000000-0000-4000-8000-000000000007', key: 'accounts_active', label: 'Contas ativas', type: 'LIMIT' as const, unit: 'contas', sortOrder: 7 },
  { id: 'f0000000-0000-4000-8000-000000000008', key: 'goals_active', label: 'Metas ativas', type: 'LIMIT' as const, unit: 'metas', sortOrder: 8 },
  { id: 'f0000000-0000-4000-8000-000000000009', key: 'wealth_management', label: 'Investimentos e financiamentos', type: 'BOOLEAN' as const, unit: null, sortOrder: 9 },
  { id: 'f0000000-0000-4000-8000-00000000000a', key: 'open_finance_connections', label: 'Conexões bancárias (Open Finance)', type: 'LIMIT' as const, unit: 'conexões', sortOrder: 10 },
  { id: 'f0000000-0000-4000-8000-00000000000b', key: 'ai_chat', label: 'Chat com seus dados (IA)', type: 'BOOLEAN' as const, unit: null, sortOrder: 11 },
];

async function seedFeatureCatalog() {
  for (const f of FEATURE_CATALOG) {
    await prisma.feature.upsert({
      where: { key: f.key },
      update: { label: f.label, type: f.type, unit: f.unit, sortOrder: f.sortOrder },
      create: { id: f.id, key: f.key, label: f.label, type: f.type, unit: f.unit, sortOrder: f.sortOrder },
    });
  }
}

function featureIdByKey(key: string): string {
  const f = FEATURE_CATALOG.find((c) => c.key === key);
  if (!f) throw new Error(`Feature key não está no catálogo: ${key}`);
  return f.id;
}

async function upsertPlan(params: {
  type: PlanType;
  name: string;
  price: number;
  description: string;
  summary: string;
  period: string;
  ctaLabel: string;
  popular: boolean;
  highlights: string[];
  marketingFeatures: MarketingFeature[];
  features: Array<{ key: string; limit: number | null }>;
}) {
  const presentation = {
    name: params.name,
    price: params.price,
    description: params.description,
    summary: params.summary,
    period: params.period,
    ctaLabel: params.ctaLabel,
    popular: params.popular,
    highlights: params.highlights,
    marketingFeatures: params.marketingFeatures as unknown as Prisma.InputJsonValue,
    isActive: true,
  };

  const plan = await prisma.plan.upsert({
    where: { type: params.type },
    update: presentation,
    create: { type: params.type, ...presentation },
  });

  await prisma.planFeature.deleteMany({ where: { planId: plan.id } });
  await prisma.planFeature.createMany({
    data: params.features.map((f) => ({
      planId: plan.id,
      featureId: featureIdByKey(f.key),
      limit: f.limit,
    })),
  });

  console.log(`✅ ${params.type} plan: ${plan.id}`);
}

async function main() {
  console.log('🌱 Seeding plans...');

  await seedFeatureCatalog();

  // ── FREE — R$ 0/mês ─────────────────────────────────────────────────────────
  await upsertPlan({
    type: PlanType.FREE,
    name: 'Gratuito',
    price: 0,
    description: 'Para quem está começando a organizar as finanças com clareza.',
    summary: 'O essencial para sair do improviso e ganhar consistência no controle financeiro.',
    period: '/mês',
    ctaLabel: 'Começar grátis',
    popular: false,
    highlights: [
      'Visualize receitas, despesas e saldo em um único dashboard.',
      'Organize até 50 transações por mês sem custo de entrada.',
      'Crie até 3 orçamentos ativos para começar com disciplina.',
    ],
    marketingFeatures: [
      { text: 'Dashboard financeiro', included: true },
      { text: 'Até 50 transações/mês', included: true },
      { text: 'Até 3 orçamentos, 2 contas e 2 metas', included: true },
      { text: 'Resumo mensal por categoria', included: true },
      { text: 'Importação PDF/CSV', included: false },
      { text: 'Insights com IA', included: false },
      { text: 'Chat com seus dados (IA)', included: false },
      { text: 'Investimentos e Financiamentos', included: false },
    ],
    features: [
      { key: 'transactions_per_month', limit: 50 },
      { key: 'budgets_active', limit: 3 },
      { key: 'accounts_active', limit: 2 },
      { key: 'goals_active', limit: 2 },
    ],
  });

  // ── PRO — R$ 29/mês ─────────────────────────────────────────────────────────
  await upsertPlan({
    type: PlanType.PRO,
    name: 'Pro ✦',
    price: 29,
    description: 'Controle financeiro completo com automação, IA e análise mais profunda.',
    summary: 'O upgrade certo para quem quer economizar tempo e tomar decisões com mais contexto.',
    period: '/mês',
    ctaLabel: 'Assinar Pro',
    popular: true,
    highlights: [
      'Importe PDF e CSV sem digitação manual para manter tudo atualizado.',
      'Receba insights com IA, análise 50-30-20 e leitura de padrões de consumo.',
      'Destrave transações e orçamentos ilimitados para crescer sem barreiras.',
    ],
    marketingFeatures: [
      { text: 'Tudo do Gratuito', included: true },
      { text: 'Transações ilimitadas', included: true },
      { text: 'Importação de PDF e CSV', included: true },
      { text: 'Insights com IA', included: true },
      { text: 'Chat com seus dados (IA)', included: true },
      { text: 'Análise 50-30-20', included: true },
      { text: 'Detecção de assinaturas', included: true },
      { text: 'Investimentos e Financiamentos', included: true },
      { text: 'Orçamentos ilimitados', included: true },
    ],
    features: [
      { key: 'transactions_per_month', limit: null },
      { key: 'budgets_active', limit: null },
      { key: 'ai_categorization', limit: null },
      { key: 'invoice_parsing', limit: null },
      { key: 'advanced_analytics', limit: null },
      { key: 'accounts_active', limit: null },
      { key: 'goals_active', limit: null },
      { key: 'wealth_management', limit: null },
      { key: 'ai_chat', limit: null },
      { key: 'open_finance_connections', limit: 3 },
    ],
  });

  // ── FAMILY — R$ 49/mês ──────────────────────────────────────────────────────
  await upsertPlan({
    type: PlanType.FAMILY,
    name: 'Família',
    price: 49,
    description: 'Todas as finanças da casa em um único lugar, com visão compartilhada.',
    summary: 'O plano para dividir decisões, alinhar prioridades e enxergar o todo sem planilhas paralelas.',
    period: '/mês',
    ctaLabel: 'Assinar Família',
    popular: false,
    highlights: [
      'Adicione até 4 membros e acompanhe a saúde financeira da família em conjunto.',
      'Compartilhe orçamentos e consolide metas sem perder visibilidade por pessoa.',
      'Alterne entre a visão de cada membro e a da família para ajustar decisões mais rápido.',
    ],
    marketingFeatures: [
      { text: 'Tudo do Pro', included: true },
      { text: 'Até 4 membros', included: true },
      { text: 'Visão financeira consolidada', included: true },
      { text: 'Orçamentos compartilhados', included: true },
      { text: 'Visão por membro', included: true },
    ],
    features: [
      { key: 'transactions_per_month', limit: null },
      { key: 'budgets_active', limit: null },
      { key: 'ai_categorization', limit: null },
      { key: 'invoice_parsing', limit: null },
      { key: 'advanced_analytics', limit: null },
      { key: 'accounts_active', limit: null },
      { key: 'goals_active', limit: null },
      { key: 'wealth_management', limit: null },
      { key: 'ai_chat', limit: null },
      { key: 'open_finance_connections', limit: 8 },
      { key: 'family_members', limit: 4 },
    ],
  });

  console.log('🌱 Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => Promise.all([prisma.$disconnect(), pool.end()]));
