import type { User } from "@/hooks/useAuth";

export type PlanKey = "free" | "pro" | "family";

export interface PlanFeature {
  text: string;
  included: boolean;
}

export interface PlanDefinition {
  key: PlanKey;
  name: string;
  price: string;
  period: string;
  description: string;
  ctaLabel: string;
  popular?: boolean;
  summary: string;
  benefits: string[];
  features: PlanFeature[];
}

export const PLAN_ORDER: PlanKey[] = ["free", "pro", "family"];

export const PLAN_DEFINITIONS: Record<PlanKey, PlanDefinition> = {
  free: {
    key: "free",
    name: "Gratuito",
    price: "R$ 0",
    period: "/mês",
    description: "Para quem está começando a organizar as finanças com clareza.",
    ctaLabel: "Começar grátis",
    summary: "O essencial para sair do improviso e ganhar consistência no controle financeiro.",
    benefits: [
      "Visualize receitas, despesas e saldo em um único dashboard.",
      "Organize até 50 transações por mês sem custo de entrada.",
      "Crie até 3 orçamentos ativos para começar com disciplina.",
    ],
    features: [
      { text: "Dashboard financeiro", included: true },
      { text: "Até 50 transações/mês", included: true },
      { text: "Até 3 orçamentos, 2 contas e 2 metas", included: true },
      { text: "Resumo mensal por categoria", included: true },
      { text: "Importação PDF/CSV", included: false },
      { text: "Insights com IA", included: false },
      { text: "Investimentos e Financiamentos", included: false },
    ],
  },
  pro: {
    key: "pro",
    name: "Pro",
    price: "R$ 29",
    period: "/mês",
    description: "Controle financeiro completo com automação, IA e análise mais profunda.",
    ctaLabel: "Assinar Pro",
    popular: true,
    summary: "O upgrade certo para quem quer economizar tempo e tomar decisões com mais contexto.",
    benefits: [
      "Importe PDF e CSV sem digitação manual para manter tudo atualizado.",
      "Receba insights com IA, divisão da renda (50-30-20 ou a sua) e leitura de padrões de consumo.",
      "Destrave transações e orçamentos ilimitados para crescer sem barreiras.",
    ],
    features: [
      { text: "Tudo do Gratuito", included: true },
      { text: "Transações ilimitadas", included: true },
      { text: "Importação de PDF e CSV", included: true },
      { text: "Insights com IA", included: true },
      { text: "Divisão da renda (50-30-20 ou a sua)", included: true },
      { text: "Detecção de assinaturas", included: true },
      { text: "Investimentos e Financiamentos", included: true },
      { text: "Orçamentos ilimitados", included: true },
    ],
  },
  family: {
    key: "family",
    name: "Família",
    price: "R$ 49",
    period: "/mês",
    description: "Todas as finanças da casa em um único lugar, com visão compartilhada.",
    ctaLabel: "Assinar Família",
    summary: "O plano para dividir decisões, alinhar prioridades e enxergar o todo sem planilhas paralelas.",
    benefits: [
      "Adicione até 4 membros e acompanhe a saúde financeira da família em conjunto.",
      "Compartilhe orçamentos e consolide metas sem perder visibilidade por pessoa.",
      "Alterne entre a visão de cada membro e a da família para ajustar decisões mais rápido.",
    ],
    features: [
      { text: "Tudo do Pro", included: true },
      { text: "Até 4 membros", included: true },
      { text: "Visão financeira consolidada", included: true },
      { text: "Orçamentos compartilhados", included: true },
      { text: "Visão por membro", included: true },
    ],
  },
};

function normalizePlanKey(raw?: string | null): PlanKey | null {
  if (!raw) return null;

  const normalized = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (["free", "gratuito", "gratis", "starter", "basic"].includes(normalized)) {
    return "free";
  }

  if (["pro", "premium"].includes(normalized)) {
    return "pro";
  }

  if (["family", "familia"].includes(normalized)) {
    return "family";
  }

  return null;
}

function mapPlanType(raw?: string | null): PlanKey | null {
  if (!raw) return null;

  if (raw === "FREE") return "free";
  if (raw === "PRO") return "pro";
  if (raw === "FAMILY") return "family";

  return normalizePlanKey(raw);
}

export function resolveCurrentPlan(user: User | null | undefined): PlanKey {
  const effectivePlan = mapPlanType(
    user?.currentPlan?.effectivePlanType ?? user?.currentPlan?.planType,
  );
  if (effectivePlan) return effectivePlan;

  return "free";
}

export function getPlanDefinition(planKey: PlanKey): PlanDefinition {
  return PLAN_DEFINITIONS[planKey];
}

export function getAllPlans(): PlanDefinition[] {
  return PLAN_ORDER.map((planKey) => PLAN_DEFINITIONS[planKey]);
}

export function getAvailableUpgrades(currentPlan: PlanKey): PlanDefinition[] {
  const currentPlanIndex = PLAN_ORDER.indexOf(currentPlan);
  return PLAN_ORDER.slice(currentPlanIndex + 1).map((planKey) => PLAN_DEFINITIONS[planKey]);
}

export function toApiPlanType(planKey: PlanKey): "FREE" | "PRO" | "FAMILY" {
  if (planKey === "free") return "FREE";
  if (planKey === "pro") return "PRO";
  return "FAMILY";
}

/** Duração do teste grátis, igual à do billing-service (`activateTrial`). */
export const TRIAL_DAYS = 7;

/**
 * O usuário pode começar o teste grátis? Espelha as recusas do `billing-service` para não
 * oferecer um botão que vai responder 409: um teste por pessoa, só a partir do Gratuito e
 * nunca para quem herda o plano de um grupo Família. Sem dado de plano, não oferece.
 */
export function canStartTrial(user: User | null | undefined): boolean {
  const plan = user?.currentPlan;
  if (!plan) return false;

  return (
    !plan.hadTrial &&
    plan.planType === "FREE" &&
    plan.effectivePlanType === "FREE" &&
    plan.status !== "TRIAL" &&
    !plan.isFamilyMember
  );
}

const FREE_LIMIT_LABELS: Array<{ key: string; one: string; many: string; suffix?: string }> = [
  { key: "transactions_per_month", one: "transação", many: "transações", suffix: " por mês" },
  { key: "budgets_active", one: "orçamento", many: "orçamentos" },
  { key: "accounts_active", one: "conta", many: "contas" },
  { key: "goals_active", one: "meta ativa", many: "metas ativas" },
];

/** Monta "50 transações por mês, 3 orçamentos, 2 contas e 2 metas ativas" a partir do plano Gratuito. */
export function describeFreeLimits(
  features: Array<{ featureKey: string; limit: number | null }> | undefined,
): string | null {
  if (!features) return null;

  const parts = FREE_LIMIT_LABELS.flatMap(({ key, one, many, suffix = "" }) => {
    const limit = features.find((feature) => feature.featureKey === key)?.limit;
    return typeof limit === "number" ? [`${limit} ${limit === 1 ? one : many}${suffix}`] : [];
  });

  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

