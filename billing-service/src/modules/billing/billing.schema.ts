import { PlanType } from '@prisma/client';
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
  status: z.enum(['ACTIVE', 'TRIAL']),
  features: z.array(planFeatureInfoSchema),
  hadTrial: z.boolean(),
  trialEndsAt: z.string().nullable(),
  daysLeftInTrial: z.number().nullable(),
  isFamilyMember: z.boolean(),
  familyGroupId: z.string().uuid().nullable(),
  isFamilyOwner: z.boolean(),
});

export const trialActivatedSchema = z.object({
  message: z.string(),
  trialEndsAt: z.string(),
  daysLeft: z.number(),
});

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
