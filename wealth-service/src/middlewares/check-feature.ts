import type { FastifyReply, FastifyRequest } from 'fastify';
import { billingServiceClient } from '../lib/billing-service.client';
import type { FeatureKey } from '../lib/feature-keys';

export interface FeatureGate {
  hasFeatureAccess(userId: string, featureKey: string): Promise<boolean>;
}

/**
 * Falha ao consultar o billing. O `statusCode` faz o error handler de `app.ts` responder
 * 503: sem a resposta do billing o gate nao libera (fail-closed), e tambem nao responde
 * 402, que mandaria um assinante PRO fazer upgrade.
 */
export class FeatureGateUnavailableError extends Error {
  readonly statusCode = 503;

  constructor() {
    super('Não foi possível verificar o seu plano agora. Tente novamente em instantes.');
    this.name = 'FeatureGateUnavailableError';
  }
}

/**
 * preHandler que exige a feature no plano do usuario. Espelha o middleware do
 * core-finance-service, mas sem cache: o wealth-service nao tem Redis e consulta o
 * billing a cada requisicao.
 */
export function checkFeature(featureKey: FeatureKey, gate: FeatureGate = billingServiceClient) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | void> => {
    const { sub: userId } = request.user;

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
      return reply.status(402).send({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey,
        upgradeHint:
          'Veja os planos disponiveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
      });
    }
  };
}
