import type { FastifyReply, FastifyRequest } from 'fastify';
import path from 'path';
import os from 'os';
import fs from 'fs';
import zlib from 'zlib';
import { promisify } from 'util';
import { prisma } from '../../lib/prisma';
import { getLogger } from '../../lib/logger-instance';
import { updateConsentsSchema, downloadParamsSchema } from './privacy.schema';

const gzip = promisify(zlib.gzip);

const EXPORT_DIR = process.env.EXPORT_DIR ?? path.join(os.tmpdir(), 'finwise-exports');
const EXPORT_RATE_LIMIT_MS = 24 * 60 * 60 * 1000;
const EXPORT_EXPIRES_MS = 7 * 24 * 60 * 60 * 1000;

const CONSENT_FIELDS = ['cookiesFunctional', 'cookiesAnalytics', 'marketingEmails', 'aiProcessing'] as const;
type ConsentField = (typeof CONSENT_FIELDS)[number];

export class PrivacyController {
  static async getConsents(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const consent = await prisma.userConsent.findUnique({ where: { userId } });

    if (!consent) {
      return reply.send({
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
      });
    }

    return reply.send({
      cookiesFunctional: consent.cookiesFunctional,
      cookiesAnalytics: consent.cookiesAnalytics,
      marketingEmails: consent.marketingEmails,
      aiProcessing: consent.aiProcessing,
      updatedAt: consent.updatedAt.toISOString(),
    });
  }

  static async updateConsents(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const updates = updateConsentsSchema.parse(request.body);

    const ipAddress = (request as any).ip ?? null;
    const userAgent = (request.headers['user-agent'] as string | undefined) ?? null;

    const existing = await prisma.userConsent.findUnique({ where: { userId } });
    const current: Record<ConsentField, boolean> = {
      cookiesFunctional: existing?.cookiesFunctional ?? false,
      cookiesAnalytics: existing?.cookiesAnalytics ?? false,
      marketingEmails: existing?.marketingEmails ?? false,
      aiProcessing: existing?.aiProcessing ?? false,
    };

    const logEntries: Array<{
      userId: string;
      field: string;
      oldValue: string;
      newValue: string;
      ipAddress: string | null;
      userAgent: string | null;
    }> = [];

    const updateData: Partial<Record<ConsentField, boolean>> = {};

    for (const field of CONSENT_FIELDS) {
      const newValue = updates[field];
      if (newValue !== undefined) {
        updateData[field] = newValue;
        if (newValue !== current[field]) {
          logEntries.push({
            userId,
            field,
            oldValue: String(current[field]),
            newValue: String(newValue),
            ipAddress,
            userAgent,
          });
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.userConsent.upsert({
        where: { userId },
        create: { userId, ...current, ...updateData },
        update: updateData,
      });
      if (logEntries.length > 0) {
        await tx.consentLog.createMany({ data: logEntries });
      }
    });

    const updated = await prisma.userConsent.findUnique({ where: { userId } });

    return reply.send({
      cookiesFunctional: updated!.cookiesFunctional,
      cookiesAnalytics: updated!.cookiesAnalytics,
      marketingEmails: updated!.marketingEmails,
      aiProcessing: updated!.aiProcessing,
      updatedAt: updated!.updatedAt.toISOString(),
    });
  }

  static async requestExport(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const recentExport = await prisma.dataExportRequest.findFirst({
      where: {
        userId,
        createdAt: { gte: new Date(Date.now() - EXPORT_RATE_LIMIT_MS) },
        status: { in: ['pending', 'processing', 'ready'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (recentExport) {
      return reply.status(429).send({
        message: 'Você já solicitou uma exportação nas últimas 24 horas. Tente novamente mais tarde.',
      });
    }

    const exportRequest = await prisma.dataExportRequest.create({
      data: { userId, status: 'pending' },
    });

    request.log.info({ userId, exportId: exportRequest.id }, 'Export request created');

    setImmediate(() => {
      runExportJob(exportRequest.id, userId).catch((err) => {
        try {
          getLogger().error({ err, exportId: exportRequest.id }, 'Export job failed');
        } catch {
          // logger not available outside request lifecycle
        }
      });
    });

    return reply.status(201).send({
      id: exportRequest.id,
      status: exportRequest.status,
      createdAt: exportRequest.createdAt.toISOString(),
    });
  }

  static async listExportRequests(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const requests = await prisma.dataExportRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return reply.send(
      requests.map((r) => ({
        id: r.id,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        completedAt: r.completedAt?.toISOString(),
        downloadUrl: r.downloadUrl,
        expiresAt: r.expiresAt?.toISOString(),
      }))
    );
  }

  static async downloadExport(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = downloadParamsSchema.parse(request.params);

    const exportRequest = await prisma.dataExportRequest.findFirst({
      where: { id, userId },
    });

    if (!exportRequest) {
      return reply.status(404).send({ message: 'Exportação não encontrada.' });
    }

    if (exportRequest.status !== 'ready') {
      return reply.status(409).send({ message: 'Exportação ainda não está pronta.' });
    }

    if (exportRequest.expiresAt && exportRequest.expiresAt < new Date()) {
      return reply.status(410).send({ message: 'O link de download expirou.' });
    }

    if (!exportRequest.filePath || !fs.existsSync(exportRequest.filePath)) {
      return reply.status(404).send({ message: 'Arquivo de exportação não encontrado.' });
    }

    const fileName = path.basename(exportRequest.filePath);
    reply.header('Content-Disposition', `attachment; filename="${fileName}"`);
    reply.header('Content-Type', 'application/gzip');

    return reply.send(fs.createReadStream(exportRequest.filePath));
  }

  static async deleteMe(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          deletedAt: new Date(),
          purgeScheduledAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      }),
      prisma.refreshToken.updateMany({
        where: { userId, revoked: false },
        data: { revoked: true },
      }),
    ]);

    request.log.info({ userId }, 'User account soft-deleted');

    return reply.status(204).send();
  }
}

export async function runExportJob(exportId: string, userId: string): Promise<void> {
  await prisma.dataExportRequest.update({
    where: { id: exportId },
    data: { status: 'processing' },
  });

  try {
    const [user, transactions, budgets, financings, investments, importedFiles, consents, consentLogs] =
      await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            email: true,
            createdAt: true,
            updatedAt: true,
            termsAcceptedAt: true,
            termsVersion: true,
            profile: { select: { displayName: true, avatarUrl: true } },
          },
        }),
        prisma.transaction.findMany({
          where: { userId },
          orderBy: { transactionDate: 'desc' },
          select: {
            id: true,
            description: true,
            amount: true,
            type: true,
            status: true,
            transactionDate: true,
            billingDate: true,
            account: true,
          },
        }),
        prisma.budget.findMany({ where: { userId } }),
        prisma.financing.findMany({ where: { userId } }),
        prisma.investment.findMany({ where: { userId } }),
        prisma.importedFile.findMany({
          where: { userId },
          select: { id: true, fileName: true, fileType: true, status: true, bank: true, createdAt: true },
        }),
        prisma.userConsent.findUnique({ where: { userId } }),
        prisma.consentLog.findMany({ where: { userId }, orderBy: { changedAt: 'desc' } }),
      ]);

    const exportData = {
      exportedAt: new Date().toISOString(),
      profile: user,
      transactions,
      budgets,
      financings,
      investments,
      importedFiles,
      consents,
      consentLogs,
    };

    const compressed = await gzip(Buffer.from(JSON.stringify(exportData, null, 2), 'utf-8'));

    fs.mkdirSync(EXPORT_DIR, { recursive: true });
    const fileName = `export-${userId.slice(0, 8)}-${exportId.slice(0, 8)}.json.gz`;
    const filePath = path.join(EXPORT_DIR, fileName);
    fs.writeFileSync(filePath, compressed);

    await prisma.dataExportRequest.update({
      where: { id: exportId },
      data: {
        status: 'ready',
        filePath,
        downloadUrl: `/me/export/download/${exportId}`,
        expiresAt: new Date(Date.now() + EXPORT_EXPIRES_MS),
        completedAt: new Date(),
      },
    });
  } catch (err) {
    await prisma.dataExportRequest.update({
      where: { id: exportId },
      data: { status: 'failed', error: err instanceof Error ? err.message : String(err) },
    });
    throw err;
  }
}
