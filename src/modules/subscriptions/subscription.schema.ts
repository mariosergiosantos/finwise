import { z } from 'zod';

const planFeatureInfoSchema = z.object({
  featureKey: z.string(),
  limit: z.number().nullable(),
});

export const planResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  type: z.enum(['FREE', 'PRO', 'FAMILY']),
  price: z.number(),
  description: z.string().nullable(),
  features: z.array(planFeatureInfoSchema),
});

export const plansListResponseSchema = z.array(planResponseSchema);

export const subscriptionInfoSchema = z.object({
  planType: z.enum(['FREE', 'PRO', 'FAMILY']),
  effectivePlanType: z.enum(['FREE', 'PRO', 'FAMILY']),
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
