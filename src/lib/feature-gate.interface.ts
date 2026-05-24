export interface FeatureGate {
  hasFeatureAccess(userId: string, featureKey: string): Promise<boolean>;
}
