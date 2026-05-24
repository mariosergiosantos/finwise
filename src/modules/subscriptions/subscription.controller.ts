import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { subscriptionService } from './subscription.service';
import {
  acceptInviteParamsSchema,
  inviteMemberBodySchema,
  removeMemberParamsSchema,
} from './subscription.schema';

export class SubscriptionController {
  /** GET /plans — público */
  static async listPlans(_request: FastifyRequest, reply: FastifyReply) {
    const plans = await prisma.plan.findMany({
      where: { isActive: true },
      include: { features: true },
      orderBy: { price: 'asc' },
    });

    return reply.send(
      plans.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        price: Number(p.price),
        description: p.description,
        features: p.features.map((f) => ({ featureKey: f.featureKey, limit: f.limit })),
      }))
    );
  }

  /** GET /subscriptions/me — protegido */
  static async getMySubscription(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const info = await subscriptionService.getSubscriptionInfo(userId);
    return reply.send(info);
  }

  /** POST /subscriptions/trial — protegido */
  static async activateTrial(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const result = await subscriptionService.activateTrial(userId);

    if (!result.success) {
      return reply.status(409).send({ message: result.reason });
    }

    const daysLeft = Math.ceil(
      (result.trialEndsAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    );

    return reply.status(201).send({
      message: 'Trial de 7 dias do plano Pro ativado com sucesso!',
      trialEndsAt: result.trialEndsAt.toISOString(),
      daysLeft,
    });
  }

  /** POST /subscriptions/family/invite — requer plano FAMILY */
  static async inviteFamilyMember(
    request: FastifyRequest<{ Body: z.infer<typeof inviteMemberBodySchema> }>,
    reply: FastifyReply
  ) {
    const { sub: ownerId } = request.user as { sub: string };
    const { email } = inviteMemberBodySchema.parse(request.body);

    const result = await subscriptionService.inviteFamilyMember(ownerId, email);

    if (!result.success) {
      return reply.status(409).send({ message: result.reason });
    }

    return reply.status(201).send({
      message: 'Convite enviado com sucesso.',
      memberId: result.memberId,
    });
  }

  /** POST /subscriptions/family/accept/:memberId — protegido */
  static async acceptFamilyInvite(
    request: FastifyRequest<{ Params: z.infer<typeof acceptInviteParamsSchema> }>,
    reply: FastifyReply
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { memberId } = acceptInviteParamsSchema.parse(request.params);

    const result = await subscriptionService.acceptFamilyInvite(userId, memberId);

    if (!result.success) {
      return reply.status(404).send({ message: result.reason });
    }

    return reply.send({ message: 'Convite aceito! Você agora faz parte do grupo familiar.' });
  }

  /** DELETE /subscriptions/family/members/:memberId — requer plano FAMILY */
  static async removeFamilyMember(
    request: FastifyRequest<{ Params: z.infer<typeof removeMemberParamsSchema> }>,
    reply: FastifyReply
  ) {
    const { sub: ownerId } = request.user as { sub: string };
    const { memberId } = removeMemberParamsSchema.parse(request.params);

    const result = await subscriptionService.removeFamilyMember(ownerId, memberId);

    if (!result.success) {
      return reply.status(404).send({ message: result.reason });
    }

    return reply.status(204).send();
  }
}
