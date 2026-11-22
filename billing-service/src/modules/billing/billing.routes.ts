import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BillingController } from './billing.controller';
import {
  activateTrialBodySchema,
  acceptInviteParamsSchema,
  applyCouponSchema,
  couponAppliedResponseSchema,
  declineInviteParamsSchema,
  familyGroupResponseSchema,
  familyInvitesResponseSchema,
  inviteMemberBodySchema,
  plansListResponseSchema,
  removeMemberParamsSchema,
  subscriptionInfoSchema,
  trialActivatedSchema,
  updateCurrentPlanSchema,
} from './billing.schema';

export async function billingRoutes(app: FastifyInstance) {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/plans', {
    schema: {
      tags: ['Billing'],
      summary: 'Listar planos disponíveis',
      description: 'Retorna os planos ativos com preços e features.',
      response: { 200: plansListResponseSchema },
    },
  }, BillingController.listPlans);

  typedApp.register(async (protectedApp) => {
    const protectedTyped = protectedApp.withTypeProvider<ZodTypeProvider>();

    protectedTyped.get('/subscriptions/me', {
      schema: {
        tags: ['Billing'],
        summary: 'Obter assinatura atual',
        description: 'Retorna o plano efetivo do usuário autenticado.',
        security: [{ bearerAuth: [] }],
        response: { 200: subscriptionInfoSchema },
      },
      preHandler: [app.authenticate],
    }, BillingController.getMySubscription);

    protectedTyped.post('/subscriptions/trial', {
      config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
      schema: {
        tags: ['Billing'],
        summary: 'Ativar trial de 7 dias',
        description: 'Ativa o período de avaliação do plano Pro (padrão) ou Família. Um único trial por usuário, de qualquer plano.',
        security: [{ bearerAuth: [] }],
        body: activateTrialBodySchema,
        response: {
          201: trialActivatedSchema,
          409: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, BillingController.activateTrial);

    protectedTyped.put('/subscriptions/me/plan', {
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
      schema: {
        tags: ['Billing'],
        summary: 'Alterar plano atual',
        description: 'Atualiza a assinatura principal do usuário autenticado.',
        security: [{ bearerAuth: [] }],
        body: updateCurrentPlanSchema,
        response: {
          200: subscriptionInfoSchema,
          402: z.object({ message: z.string(), checkoutRequired: z.literal(true) }),
          403: z.object({ message: z.string(), paidPlanUnavailable: z.literal(true) }),
          404: z.object({ message: z.string() }),
          502: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, BillingController.updateCurrentPlan);

    protectedTyped.get('/subscriptions/family', {
      schema: {
        tags: ['Billing'],
        summary: 'Obter grupo familiar',
        description: 'Retorna o grupo familiar do usuário (dono ou membro ativo) com seus integrantes. Convites pendentes só aparecem para o dono.',
        security: [{ bearerAuth: [] }],
        response: { 200: familyGroupResponseSchema },
      },
      preHandler: [app.authenticate],
    }, BillingController.getMyFamily);

    protectedTyped.get('/subscriptions/family/invites', {
      schema: {
        tags: ['Billing'],
        summary: 'Listar convites familiares pendentes',
        description: 'Convites de grupo familiar endereçados ao usuário autenticado e ainda não respondidos.',
        security: [{ bearerAuth: [] }],
        response: { 200: familyInvitesResponseSchema },
      },
      preHandler: [app.authenticate],
    }, BillingController.listMyFamilyInvites);

    protectedTyped.post('/subscriptions/family/invites/:memberId/decline', {
      schema: {
        tags: ['Billing'],
        summary: 'Recusar convite de grupo familiar',
        description: 'O usuário convidado recusa um convite pendente.',
        security: [{ bearerAuth: [] }],
        params: declineInviteParamsSchema,
        response: {
          200: z.object({ message: z.string() }),
          404: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, BillingController.declineFamilyInvite);

    protectedTyped.post('/subscriptions/family/leave', {
      schema: {
        tags: ['Billing'],
        summary: 'Sair do grupo familiar',
        description: 'Membro ativo deixa o grupo e perde o acesso herdado do plano Família.',
        security: [{ bearerAuth: [] }],
        response: {
          200: z.object({ message: z.string() }),
          404: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, BillingController.leaveFamily);

    protectedTyped.post('/subscriptions/family/invite', {
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
      schema: {
        tags: ['Billing'],
        summary: 'Convidar membro para o grupo familiar',
        description: 'Apenas donos do plano Família. Convida usuário pelo e-mail.',
        security: [{ bearerAuth: [] }],
        body: inviteMemberBodySchema,
        response: {
          201: z.object({ message: z.string(), memberId: z.string().uuid() }),
          409: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, BillingController.inviteFamilyMember);

    protectedTyped.post('/subscriptions/family/accept/:memberId', {
      schema: {
        tags: ['Billing'],
        summary: 'Aceitar convite de grupo familiar',
        description: 'O usuário convidado aceita o convite e passa a herdar features do plano Família.',
        security: [{ bearerAuth: [] }],
        params: acceptInviteParamsSchema,
        response: {
          200: z.object({ message: z.string() }),
          404: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, BillingController.acceptFamilyInvite);

    protectedTyped.delete('/subscriptions/family/members/:memberId', {
      schema: {
        tags: ['Billing'],
        summary: 'Remover membro do grupo familiar',
        description: 'Apenas donos do plano Família. Remove o membro e revoga seu acesso herdado.',
        security: [{ bearerAuth: [] }],
        params: removeMemberParamsSchema,
        response: {
          204: z.object({}).optional(),
          404: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, BillingController.removeFamilyMember);

    protectedTyped.post('/subscriptions/coupon/apply', {
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
      schema: {
        tags: ['Billing'],
        summary: 'Aplicar cupom promocional',
        description: 'Aplica um cupom na assinatura atual do usuário autenticado.',
        security: [{ bearerAuth: [] }],
        body: applyCouponSchema,
        response: {
          201: couponAppliedResponseSchema,
          403: z.object({ message: z.string() }),
          404: z.object({ message: z.string() }),
          409: z.object({ message: z.string() }),
          422: z.object({ message: z.string() }),
        },
      },
      preHandler: [app.authenticate],
    }, BillingController.applyCoupon);
  });
}
