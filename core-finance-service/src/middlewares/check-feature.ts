import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FeatureKey } from '../lib/feature-keys';
import type { FeatureGate } from '../lib/feature-gate.interface';
import { billingFeatureGateClient } from '../lib/billing-service.client';

const defaultGate: FeatureGate = billingFeatureGateClient;

/**
 * Falha ao consultar o billing. O `statusCode` faz o error handler de `app.ts` responder 503:
 * sem a resposta do billing o gate nao libera (fail-closed), e tambem nao responde 402, que
 * mandaria um assinante pago fazer upgrade.
 */
export class FeatureGateUnavailableError extends Error {
  readonly statusCode = 503;

  constructor() {
    super('Não foi possível verificar o seu plano agora. Tente novamente em instantes.');
    this.name = 'FeatureGateUnavailableError';
  }
}

export function checkFeature(featureKey: FeatureKey, gate: FeatureGate = defaultGate) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | void> => {
    const { sub: userId } = request.user as { sub: string };

    let hasAccess: boolean;
    try {
      hasAccess = await gate.hasFeatureAccess(userId, featureKey);
    } catch (error) {
      request.log.warn(
        { featureKey, error: error instanceof Error ? error.message : String(error) },
        'Feature gate lookup failed',
      );
      throw new FeatureGateUnavailableError();
    }

    if (!hasAccess) {
      // `return reply` encerra a cadeia: sem ele o handler da rota ainda rodava apos o 402.
      return reply.status(402).send({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey,
        upgradeHint:
          'Veja os planos disponiveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
      });
    }
  };
}
