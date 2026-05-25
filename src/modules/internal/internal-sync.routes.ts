import type { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma';
import { verifyServiceToken } from '../../middlewares/verify-service-token';

export async function internalSyncRoutes(app: FastifyInstance) {
  app.put('/users/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.user.upsert({
      where: { id },
      update: {
        email: body.email,
        password: body.password,
        termsAcceptedAt: body.termsAcceptedAt ? new Date(body.termsAcceptedAt) : null,
        termsVersion: body.termsVersion ?? null,
        deletedAt: body.deletedAt ? new Date(body.deletedAt) : null,
        purgeScheduledAt: body.purgeScheduledAt ? new Date(body.purgeScheduledAt) : null,
      },
      create: {
        id,
        email: body.email,
        password: body.password,
        termsAcceptedAt: body.termsAcceptedAt ? new Date(body.termsAcceptedAt) : null,
        termsVersion: body.termsVersion ?? null,
        deletedAt: body.deletedAt ? new Date(body.deletedAt) : null,
        purgeScheduledAt: body.purgeScheduledAt ? new Date(body.purgeScheduledAt) : null,
      },
    });

    return reply.status(204).send();
  });

  app.put('/profiles/:userId', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { userId } = request.params as { userId: string };

    await prisma.profile.upsert({
      where: { userId },
      update: {
        ...(body.displayName !== undefined && { displayName: body.displayName ?? null }),
        ...(body.avatarUrl !== undefined && { avatarUrl: body.avatarUrl ?? null }),
      },
      create: {
        userId,
        displayName: body.displayName ?? null,
        avatarUrl: body.avatarUrl ?? null,
      },
    });

    return reply.status(204).send();
  });

  app.put('/refresh-tokens/:tokenHash', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { tokenHash } = request.params as { tokenHash: string };

    await prisma.refreshToken.upsert({
      where: { tokenHash },
      update: {
        userId: body.userId,
        expiresAt: new Date(body.expiresAt),
        revoked: body.revoked,
      },
      create: {
        userId: body.userId,
        tokenHash,
        expiresAt: new Date(body.expiresAt),
        revoked: body.revoked,
      },
    });

    return reply.status(204).send();
  });

  app.put('/consents/:userId', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { userId } = request.params as { userId: string };

    await prisma.userConsent.upsert({
      where: { userId },
      update: {
        cookiesFunctional: body.cookiesFunctional,
        cookiesAnalytics: body.cookiesAnalytics,
        marketingEmails: body.marketingEmails,
        aiProcessing: body.aiProcessing,
      },
      create: {
        userId,
        cookiesFunctional: body.cookiesFunctional,
        cookiesAnalytics: body.cookiesAnalytics,
        marketingEmails: body.marketingEmails,
        aiProcessing: body.aiProcessing,
      },
    });

    return reply.status(204).send();
  });

  app.post('/consent-logs/bulk', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as { logs: any[] };

    if (body.logs.length > 0) {
      await prisma.consentLog.createMany({
        data: body.logs.map((log) => ({
          id: log.id,
          userId: log.userId,
          field: log.field,
          oldValue: log.oldValue ?? null,
          newValue: log.newValue ?? null,
          changedAt: new Date(log.changedAt),
          ipAddress: log.ipAddress ?? null,
          userAgent: log.userAgent ?? null,
        })),
        skipDuplicates: true,
      });
    }

    return reply.status(204).send();
  });

  app.put('/data-export-requests/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.dataExportRequest.upsert({
      where: { id },
      update: {
        userId: body.userId,
        status: body.status,
        filePath: body.filePath ?? null,
        downloadUrl: body.downloadUrl ?? null,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        error: body.error ?? null,
        completedAt: body.completedAt ? new Date(body.completedAt) : null,
      },
      create: {
        id,
        userId: body.userId,
        status: body.status,
        filePath: body.filePath ?? null,
        downloadUrl: body.downloadUrl ?? null,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        error: body.error ?? null,
        createdAt: new Date(body.createdAt),
        completedAt: body.completedAt ? new Date(body.completedAt) : null,
      },
    });

    return reply.status(204).send();
  });
}
