/**
 * Chaves de feature do billing-service consultadas pelo ai-service.
 * Espelha `billing-service/src/lib/feature-keys.ts` (fonte da verdade), só com as chaves usadas aqui.
 */
export const FEATURE_KEYS = {
  AI_CATEGORIZATION: 'ai_categorization',
  AI_CHAT: 'ai_chat',
  WEALTH_MANAGEMENT: 'wealth_management',
  ADVANCED_ANALYTICS: 'advanced_analytics',
} as const;

export type FeatureKey = (typeof FEATURE_KEYS)[keyof typeof FEATURE_KEYS];
