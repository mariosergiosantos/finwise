import type { FastifyReply, FastifyRequest } from 'fastify';
import { billingService } from '../billing/billing.service';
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
      generatedAt: new Date().toISOString(),
    });
  }
}
