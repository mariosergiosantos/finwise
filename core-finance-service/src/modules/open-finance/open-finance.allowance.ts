import { FEATURE_KEYS } from '../../lib/feature-keys';
import { prisma } from '../../lib/prisma';
import type { SubscriptionSnapshot } from '../../lib/billing-service.client';

const TRIAL_CONNECTION_LIMIT = 1;

export type AllowanceGate = { getSubscriptionInfo(userId: string): Promise<SubscriptionSnapshot> };

/** `undefined`: plano sem a feature. `null`: sem limite. */
export async function getConnectionAllowance(gate: AllowanceGate, userId: string): Promise<number | null | undefined> {
  const subscription = await gate.getSubscriptionInfo(userId);
  const feature = subscription.features.find((item) => item.featureKey === FEATURE_KEYS.OPEN_FINANCE_CONNECTIONS);

  if (!feature) return undefined;
  if (feature.limit === null) return null;

  return subscription.status === 'TRIAL' ? Math.min(feature.limit, TRIAL_CONNECTION_LIMIT) : feature.limit;
}

export function countConnections(userId: string): Promise<number> {
  return prisma.openFinanceConnection.count({ where: { userId, status: { not: 'revoked' } } });
}

/**
 * Checagem no momento de registrar: tokens pendentes nao ocupam vaga, entao a checagem ao
 * emitir o token sozinha deixaria conectar varios bancos com o limite ainda livre.
 */
export async function hasRoomForConnection(gate: AllowanceGate, userId: string): Promise<boolean> {
  const allowance = await getConnectionAllowance(gate, userId);

  if (allowance === undefined) return false;
  if (allowance === null) return true;

  return (await countConnections(userId)) < allowance;
}
