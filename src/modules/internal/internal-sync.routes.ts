import { FamilyMemberStatus, SubscriptionStatus } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma';
import { verifyServiceToken } from '../../middlewares/verify-service-token';

export async function internalSyncRoutes(app: FastifyInstance) {
  app.put('/user-subscriptions/:userId', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { userId } = request.params as { userId: string };

    await prisma.userSubscription.upsert({
      where: { userId },
      update: {
        planId: body.planId,
        status: body.status as SubscriptionStatus,
        trialEndsAt: body.trialEndsAt ? new Date(body.trialEndsAt) : null,
        hadTrial: body.hadTrial,
      },
      create: {
        userId,
        planId: body.planId,
        status: body.status as SubscriptionStatus,
        trialEndsAt: body.trialEndsAt ? new Date(body.trialEndsAt) : null,
        hadTrial: body.hadTrial,
      },
    });

    return reply.status(204).send();
  });

  app.put('/family-groups/:ownerId', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { ownerId } = request.params as { ownerId: string };

    await prisma.familyGroup.upsert({
      where: { ownerId },
      update: { maxMembers: body.maxMembers },
      create: {
        ownerId,
        maxMembers: body.maxMembers,
      },
    });

    return reply.status(204).send();
  });

  app.put('/family-members/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.familyMember.upsert({
      where: { id },
      update: {
        familyGroupId: body.familyGroupId,
        userId: body.userId,
        status: body.status as FamilyMemberStatus,
        invitedAt: body.invitedAt ? new Date(body.invitedAt) : undefined,
        joinedAt: body.joinedAt ? new Date(body.joinedAt) : null,
      },
      create: {
        id,
        familyGroupId: body.familyGroupId,
        userId: body.userId,
        status: body.status as FamilyMemberStatus,
        invitedAt: body.invitedAt ? new Date(body.invitedAt) : undefined,
        joinedAt: body.joinedAt ? new Date(body.joinedAt) : null,
      },
    });

    return reply.status(204).send();
  });
}
