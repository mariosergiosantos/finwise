import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FeatureKey } from '../lib/feature-keys';
import { subscriptionService } from '../modules/subscriptions/subscription.service';

/**
 * Factory de preHandler para gate de features booleanas.
 *
 * Uso em rota individual:
 *   preHandler: [verifyJWT, checkFeature(FEATURE_KEYS.AI_CATEGORIZATION)]
 *
 * Uso em plugin inteiro (bloqueia todas as rotas do plugin):
 *   typedApp.addHook('preHandler', checkFeature(FEATURE_KEYS.ADVANCED_ANALYTICS))
 *
 * Retorna 402 Payment Required se o usuário não tem a feature no plano efetivo.
 */
export function checkFeature(featureKey: FeatureKey) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const { sub: userId } = request.user as { sub: string };

    const hasAccess = await subscriptionService.hasFeatureAccess(userId, featureKey);

    if (!hasAccess) {
      reply.status(402).send({
        message: 'Esta funcionalidade requer um plano superior.',
        featureKey,
        upgradeHint:
          'Veja os planos disponíveis em GET /plans ou ative o trial em POST /subscriptions/trial.',
      });
    }
  };
}
