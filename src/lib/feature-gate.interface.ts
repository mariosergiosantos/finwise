/**
 * Interface de verificação de feature gate.
 *
 * Permite trocar a implementação in-process (SubscriptionService)
 * por uma chamada HTTP ao billing-service na Fase 2 da migração,
 * sem alterar o middleware check-feature ou as rotas.
 */
export interface FeatureGate {
  hasFeatureAccess(userId: string, featureKey: string): Promise<boolean>;
}
