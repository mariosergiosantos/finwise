import type { CategoryRuleType } from "@/hooks/useUserCategories";
import type { IncomeBucketKey, IncomePlanPreset } from "@/hooks/useAnalytics";

/** Nome de cada fatia do plano de divisão da renda, igual na Análise e nas categorias. */
export const BUCKET_LABELS: Record<IncomeBucketKey, string> = {
  essential: "Essencial",
  lifestyle: "Estilo de vida",
  future: "Futuro",
};

export const BUCKET_HINTS: Record<IncomeBucketKey, string> = {
  essential: "Moradia, mercado, saúde, transporte",
  lifestyle: "Lazer, restaurantes, compras",
  future: "Metas, investimentos, reserva",
};

export const RULE_TYPE_BUCKET: Record<CategoryRuleType, IncomeBucketKey> = {
  ESSENTIAL: "essential",
  LIFESTYLE: "lifestyle",
  FINANCIAL_GOALS: "future",
};

export const RULE_TYPE_OPTIONS: { value: CategoryRuleType; label: string }[] = [
  { value: "ESSENTIAL", label: BUCKET_LABELS.essential },
  { value: "LIFESTYLE", label: BUCKET_LABELS.lifestyle },
  { value: "FINANCIAL_GOALS", label: BUCKET_LABELS.future },
];

export interface IncomePlanPresetOption {
  value: IncomePlanPreset;
  label: string;
  essentialPct: number;
  lifestylePct: number;
  futurePct: number;
}

export const INCOME_PLAN_PRESETS: IncomePlanPresetOption[] = [
  { value: "50-30-20", label: "50-30-20 (clássico)", essentialPct: 50, lifestylePct: 30, futurePct: 20 },
  { value: "60-20-20", label: "60-20-20 (custo de vida alto)", essentialPct: 60, lifestylePct: 20, futurePct: 20 },
  { value: "70-20-10", label: "70-20-10 (começando a poupar)", essentialPct: 70, lifestylePct: 20, futurePct: 10 },
];
