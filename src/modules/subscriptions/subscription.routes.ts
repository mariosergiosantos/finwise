import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { verifyJWT } from '../../middlewares/verify-jwt';
import { SubscriptionController } from './subscription.controller';
import {
  acceptInviteParamsSchema,
  inviteMemberBodySchema,
  plansListResponseSchema,
  removeMemberParamsSchema,
  subscriptionInfoSchema,
  trialActivatedSchema,
} from './subscription.schema';

export async function subscriptionRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // ── Público — escopo separado sem JWT ─────────────────────────────────────
  // Em Fastify, addHook aplica-se a TODAS as rotas do escopo, independente da
  // ordem de registro. Por isso as rotas públicas ficam aqui, no escopo pai,
  // e as protegidas ficam em um register() filho com o hook JWT.

  typedApp.get('/plans', {
    schema: {
      tags: ['Subscriptions'],
      summary: 'Listar planos disponíveis',
      description: 'Retorna os planos Gratuito, Pro ✦ e Família com preços e features.',
      response: { 200: plansListResponseSchema },
    },
  }, SubscriptionController.listPlans);

  // ── Protegido — escopo filho com verifyJWT ────────────────────────────────

  typedApp.register(async (protected_) => {
    const protectedTyped = protected_.withTypeProvider<ZodTypeProvider>();

    protectedTyped.addHook('onRequest', verifyJWT);

    protectedTyped.get('/subscriptions/me', {
      schema: {
        tags: ['Subscriptions'],
        summary: 'Minha assinatura atual',
        description:
          'Retorna o plano efetivo do usuário, status do trial e informações de grupo familiar.',
        security: [{ bearerAuth: [] }],
        response: { 200: subscriptionInfoSchema },
      },
    }, SubscriptionController.getMySubscription);

    protectedTyped.post('/subscriptions/trial', {
      config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
      schema: {
        tags: ['Subscriptions'],
        summary: 'Ativar trial de 7 dias (Pro)',
        description:
          'Ativa o período de avaliação gratuita do plano Pro por 7 dias. Uma vez por conta.',
        security: [{ bearerAuth: [] }],
        response: {
          201: trialActivatedSchema,
          409: z.object({ message: z.string() }),
        },
      },
    }, SubscriptionController.activateTrial);

    protectedTyped.post('/subscriptions/family/invite', {
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
      schema: {
        tags: ['Subscriptions'],
        summary: 'Convidar membro para o grupo familiar',
        description: 'Apenas donos do plano Família. Convida usuário pelo e-mail.',
        security: [{ bearerAuth: [] }],
        body: inviteMemberBodySchema,
        response: {
          201: z.object({ message: z.string(), memberId: z.string().uuid() }),
          409: z.object({ message: z.string() }),
        },
      },
    }, SubscriptionController.inviteFamilyMember);

    protectedTyped.post('/subscriptions/family/accept/:memberId', {
      schema: {
        tags: ['Subscriptions'],
        summary: 'Aceitar convite de grupo familiar',
        description:
          'O usuário convidado aceita o convite e passa a herdar features do plano Família.',
        security: [{ bearerAuth: [] }],
        params: acceptInviteParamsSchema,
        response: {
          200: z.object({ message: z.string() }),
          404: z.object({ message: z.string() }),
        },
      },
    }, SubscriptionController.acceptFamilyInvite);

    protectedTyped.delete('/subscriptions/family/members/:memberId', {
      schema: {
        tags: ['Subscriptions'],
        summary: 'Remover membro do grupo familiar',
        description: 'Apenas donos do plano Família. Remove o membro e revoga seu acesso.',
        security: [{ bearerAuth: [] }],
        params: removeMemberParamsSchema,
        response: {
          204: z.object({}).optional(),
          404: z.object({ message: z.string() }),
        },
      },
    }, SubscriptionController.removeFamilyMember);
  });
}
