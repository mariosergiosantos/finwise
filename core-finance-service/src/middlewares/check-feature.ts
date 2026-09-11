import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FeatureKey } from '../lib/feature-keys';
import type { FeatureGate } from '../lib/feature-gate.interface';
import { billingFeatureGateClient } from '../lib/billing-service.client';

const defaultGate: FeatureGate = billingFeatureGateClient;

export function checkFeature(featureKey: FeatureKey, gate: FeatureGate = defaultGate) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const { sub: userId } = request.user as { sub: string };

    const hasAccess = await gate.hasFeatureAccess(userId, featureKey);

    if (!hasAccess) {
      reply.status(402).send({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey,
        upgradeHint:
          'Veja os planos disponiveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
      });
    }
  };
}
