/**
 * Chaves de feature do billing-service consultadas por este servico. A fonte canonica
 * e `billing-service/src/lib/feature-keys.ts`; aqui fica so o que o wealth usa.
 */
export const FEATURE_KEYS = {
  WEALTH_MANAGEMENT: 'wealth_management',
} as const;

export type FeatureKey = (typeof FEATURE_KEYS)[keyof typeof FEATURE_KEYS];
