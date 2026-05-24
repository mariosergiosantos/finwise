// src/lib/feature-keys.ts

/** Chaves de features do sistema de planos. */
export const FEATURE_KEYS = {
  // Limites de quantidade (verificados nos services de domínio)
  TRANSACTIONS_PER_MONTH: 'transactions_per_month',
  BUDGETS_ACTIVE: 'budgets_active',
  FAMILY_MEMBERS: 'family_members',

  // Features booleanas (bloqueiam a rota inteira via checkFeature)
  AI_CATEGORIZATION: 'ai_categorization',
  INVOICE_PARSING: 'invoice_parsing',
  ADVANCED_ANALYTICS: 'advanced_analytics',
} as const;

export type FeatureKey = (typeof FEATURE_KEYS)[keyof typeof FEATURE_KEYS];
