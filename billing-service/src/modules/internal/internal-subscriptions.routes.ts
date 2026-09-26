import type { FastifyInstance } from 'fastify';
import { SubscriptionStatus } from '@prisma/client';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyServiceToken } from '../../middlewares/verify-service-token';
import { requireInternalIssuer } from '../../middlewares/require-internal-issuer';
import { InternalSubscriptionsController } from './internal-subscriptions.controller';
import { internalSubscriptionParamsSchema } from './internal-subscriptions.schema';

// Chamadores reais (grep de `signInternalToken('billing-service')` em
// */src/lib/billing-service.client.ts) — ver fase-2-report.md.
const SUBSCRIPTION_READERS = ['ai-service', 'core-finance-service', 'wealth-service'];

export async function internalSubscriptionsRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/:userId/features', {
    schema: {
      tags: ['Internal'],
      summary: 'Obter snapshot interno de features',
      description: 'Endpoint interno protegido por X-Service-Token para consulta de feature gate.',
      params: internalSubscriptionParamsSchema,
      response: {
        200: z.object({
          userId: z.string().uuid(),
          planType: z.enum(['FREE', 'PRO', 'FAMILY']),
          effectivePlanType: z.enum(['FREE', 'PRO', 'FAMILY']),
          status: z.nativeEnum(SubscriptionStatus),
          features: z.array(z.object({
            featureKey: z.string(),
            limit: z.number().nullable(),
          })),
          generatedAt: z.string(),
        }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(SUBSCRIPTION_READERS)],
  }, InternalSubscriptionsController.getFeatures);

  typedApp.get('/:userId/family', {
    schema: {
      tags: ['Internal'],
      summary: 'Obter integrantes ativos do grupo familiar',
      description: 'Endpoint interno protegido por X-Service-Token. Retorna o dono e os membros ativos do grupo do usuário enquanto o dono estiver no plano Família; caso contrário, apenas o próprio usuário.',
      params: internalSubscriptionParamsSchema,
      response: {
        200: z.object({
          userId: z.string().uuid(),
          familyGroupId: z.string().uuid().nullable(),
          memberIds: z.array(z.string().uuid()),
        }),
      },
    },
    preHandler: [verifyServiceToken, requireInternalIssuer(SUBSCRIPTION_READERS)],
  }, InternalSubscriptionsController.getFamily);
}
