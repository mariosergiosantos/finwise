import type { FastifyReply, FastifyRequest } from 'fastify';
import { billingService } from '../billing/billing.service';
import { familyService } from '../billing/family.service';
import { internalSubscriptionParamsSchema } from './internal-subscriptions.schema';

export class InternalSubscriptionsController {
  static async getFeatures(
    request: FastifyRequest<{ Params: { userId: string } }>,
    reply: FastifyReply,
  ) {
    const { userId } = internalSubscriptionParamsSchema.parse(request.params);
    const info = await billingService.getSubscriptionInfo(userId);
    return reply.send({
      userId,
      planType: info.planType,
      effectivePlanType: info.effectivePlanType,
      status: info.status,
      features: info.features,
      hadTrial: info.hadTrial,
      trialEndsAt: info.trialEndsAt,
      daysLeftInTrial: info.daysLeftInTrial,
      isFamilyMember: info.isFamilyMember,
      familyGroupId: info.familyGroupId,
      isFamilyOwner: info.isFamilyOwner,
      currentPeriodEnd: info.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: info.cancelAtPeriodEnd ?? false,
      generatedAt: new Date().toISOString(),
    });
  }

  static async getFamily(
    request: FastifyRequest<{ Params: { userId: string } }>,
    reply: FastifyReply,
  ) {
    const { userId } = internalSubscriptionParamsSchema.parse(request.params);
    const membership = await familyService.getActiveMembership(userId);
    return reply.send({ userId, ...membership });
  }
}
