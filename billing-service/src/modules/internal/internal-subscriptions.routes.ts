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
// Revisao final (pentest 2026-09-26, achado C2): auth-service chama esta rota
// em getBillingSnapshot() (auth-service/src/lib/billing-service.client.ts) para
// montar o claim planType do access token e o /auth/me; a omissao original
// fazia esse 403 cair no fallback FREE do auth (current-plan.ts), rebaixando
// silenciosamente todo usuario PRO/FAMILY.
const SUBSCRIPTION_READERS = ['ai-service', 'auth-service', 'core-finance-service'];

// Lote final (achado 2, pentest 2026-09-26): /family tem allowlist propria e
// mais estreita — so core-finance-service de fato chama
// esta rota (grep em */src/lib/billing-service.client.ts); ai-service so usa
// /features para feature gates e nao precisa de dados de grupo familiar.
const FAMILY_READERS = ['core-finance-service'];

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
          // O auth-service monta o currentPlan do /auth/me com isto: antes eram fixos (false/null) lá.
          hadTrial: z.boolean().default(false),
          trialEndsAt: z.string().nullable().default(null),
          daysLeftInTrial: z.number().nullable().default(null),
          isFamilyMember: z.boolean().default(false),
          familyGroupId: z.string().uuid().nullable().default(null),
          isFamilyOwner: z.boolean().default(false),
          currentPeriodEnd: z.string().nullable().default(null),
          cancelAtPeriodEnd: z.boolean().default(false),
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
    preHandler: [verifyServiceToken, requireInternalIssuer(FAMILY_READERS)],
  }, InternalSubscriptionsController.getFamily);
}
