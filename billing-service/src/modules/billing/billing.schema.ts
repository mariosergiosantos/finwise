import { PlanType, SubscriptionStatus } from '@prisma/client';
import { z } from 'zod';

const planFeatureInfoSchema = z.object({
  featureKey: z.string(),
  limit: z.number().nullable(),
});

const marketingFeatureSchema = z.object({
  text: z.string(),
  included: z.boolean(),
});

export const planResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  type: z.nativeEnum(PlanType),
  price: z.number(),
  description: z.string().nullable(),
  summary: z.string().nullable(),
  period: z.string(),
  ctaLabel: z.string().nullable(),
  popular: z.boolean(),
  highlights: z.array(z.string()),
  marketingFeatures: z.array(marketingFeatureSchema),
  features: z.array(planFeatureInfoSchema),
});

export const plansListResponseSchema = z.array(planResponseSchema);

export const subscriptionInfoSchema = z.object({
  planType: z.nativeEnum(PlanType),
  effectivePlanType: z.nativeEnum(PlanType),
  planName: z.string(),
  // Todos os status do Prisma: PAST_DUE (carência), CANCELED e INCOMPLETE também chegam aqui.
  status: z.nativeEnum(SubscriptionStatus),
  features: z.array(planFeatureInfoSchema),
  hadTrial: z.boolean(),
  trialEndsAt: z.string().nullable(),
  daysLeftInTrial: z.number().nullable(),
  isFamilyMember: z.boolean(),
  familyGroupId: z.string().uuid().nullable(),
  isFamilyOwner: z.boolean(),
  // Com default: um snapshot antigo em cache não traz estes campos e não pode quebrar a resposta.
  currentPeriodEnd: z.string().nullable().default(null),
  cancelAtPeriodEnd: z.boolean().default(false),
});

export const trialActivatedSchema = z.object({
  message: z.string(),
  trialEndsAt: z.string(),
  daysLeft: z.number(),
});

export const activateTrialBodySchema = z.object({
  planType: z.enum(['PRO', 'FAMILY']).default('PRO').describe('Plano do trial (padrão: PRO)'),
  // `.nullish()` (não só `.optional()`): sem payload, o Fastify entrega `request.body` como
  // `null`, não `undefined` — o próprio `light-my-request` dos testes de integração reproduz
  // isso.
}).nullish();

export const inviteMemberBodySchema = z.object({
  email: z.string().email().describe('E-mail do usuário a ser convidado'),
});

export const acceptInviteParamsSchema = z.object({
  memberId: z.string().uuid().describe('ID do convite de membership'),
});

export const removeMemberParamsSchema = z.object({
  memberId: z.string().uuid().describe('ID do membro a remover'),
});

export const updateCurrentPlanSchema = z.object({
  planType: z.nativeEnum(PlanType).describe('Plano selecionado pelo usuário'),
});

export const applyCouponSchema = z.object({
  couponCode: z.string().trim().min(1).describe('Cupom promocional'),
});

export const couponAppliedResponseSchema = z.object({
  message: z.string(),
  couponCode: z.string(),
  promotionName: z.string(),
  discountAmount: z.number(),
});

export const familyMemberSchema = z.object({
  memberId: z.string().uuid().nullable(),
  userId: z.string().uuid(),
  email: z.string().nullable(),
  displayName: z.string().nullable(),
  role: z.enum(['OWNER', 'MEMBER']),
  status: z.enum(['PENDING', 'ACTIVE', 'REMOVED']),
  joinedAt: z.string().nullable(),
});

export const familyGroupResponseSchema = z.object({
  group: z.object({
    groupId: z.string().uuid(),
    ownerId: z.string().uuid(),
    maxMembers: z.number(),
    isOwner: z.boolean(),
    isActive: z.boolean(),
    members: z.array(familyMemberSchema),
  }).nullable(),
});

export const familyInvitesResponseSchema = z.object({
  invites: z.array(z.object({
    memberId: z.string().uuid(),
    ownerId: z.string().uuid(),
    ownerName: z.string().nullable(),
    ownerEmail: z.string().nullable(),
    invitedAt: z.string(),
  })),
});

export const declineInviteParamsSchema = z.object({
  memberId: z.string().uuid().describe('ID do convite de membership'),
});
