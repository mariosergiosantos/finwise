import path from 'path';
import os from 'os';
import fs from 'fs';
import zlib from 'zlib';
import { randomUUID } from 'crypto';
import { promisify } from 'util';
import { authServiceSyncClient } from '../../lib/auth-service-sync.client';
import { prisma } from '../../lib/prisma';

const gzip = promisify(zlib.gzip);

const EXPORT_DIR = process.env.EXPORT_DIR ?? path.join(os.tmpdir(), 'finwise-exports');
const EXPORT_RATE_LIMIT_MS = 24 * 60 * 60 * 1000;
const EXPORT_EXPIRES_MS = 7 * 24 * 60 * 60 * 1000;

const CONSENT_FIELDS = ['cookiesFunctional', 'cookiesAnalytics', 'marketingEmails', 'aiProcessing'] as const;
type ConsentField = (typeof CONSENT_FIELDS)[number];

type ConsentResponse = {
  cookiesFunctional: boolean;
  cookiesAnalytics: boolean;
  marketingEmails: boolean;
  aiProcessing: boolean;
  updatedAt?: string;
};

type ExportRequestItem = {
  id: string;
  status: string;
  createdAt: string;
  completedAt?: string;
  downloadUrl?: string | null;
  expiresAt?: string | null;
};

export class PrivacyService {
  async getConsents(userId: string): Promise<ConsentResponse> {
    const consent = await prisma.userConsent.findUnique({ where: { userId } });

    if (!consent) {
      return {
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
      };
    }

    return {
      cookiesFunctional: consent.cookiesFunctional,
      cookiesAnalytics: consent.cookiesAnalytics,
      marketingEmails: consent.marketingEmails,
      aiProcessing: consent.aiProcessing,
      updatedAt: consent.updatedAt.toISOString(),
    };
  }

  async updateConsents(
    userId: string,
    updates: Partial<Record<ConsentField, boolean>>,
    ipAddress: string | null,
    userAgent: string | null
  ): Promise<ConsentResponse> {
    const existing = await prisma.userConsent.findUnique({ where: { userId } });
    const current: Record<ConsentField, boolean> = {
      cookiesFunctional: existing?.cookiesFunctional ?? false,
      cookiesAnalytics: existing?.cookiesAnalytics ?? false,
      marketingEmails: existing?.marketingEmails ?? false,
      aiProcessing: existing?.aiProcessing ?? false,
    };

    const logEntries: Array<{
      id: string;
      userId: string;
      field: string;
      oldValue: string;
      newValue: string;
      changedAt: Date;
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
            id: randomUUID(),
            userId,
            field,
            oldValue: String(current[field]),
            newValue: String(newValue),
            changedAt: new Date(),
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
    if (!updated) throw new Error('Consent record not found after upsert');

    await authServiceSyncClient.syncConsent({
      userId,
      cookiesFunctional: updated.cookiesFunctional,
      cookiesAnalytics: updated.cookiesAnalytics,
      marketingEmails: updated.marketingEmails,
      aiProcessing: updated.aiProcessing,
    });

    await authServiceSyncClient.bulkSyncConsentLogs({
      logs: logEntries.map((entry) => ({
        id: entry.id,
        userId: entry.userId,
        field: entry.field,
        oldValue: entry.oldValue,
        newValue: entry.newValue,
        changedAt: entry.changedAt,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
      })),
    });

    return {
      cookiesFunctional: updated.cookiesFunctional,
      cookiesAnalytics: updated.cookiesAnalytics,
      marketingEmails: updated.marketingEmails,
      aiProcessing: updated.aiProcessing,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async checkExportRateLimit(userId: string): Promise<boolean> {
    const recentExport = await prisma.dataExportRequest.findFirst({
      where: {
        userId,
        createdAt: { gte: new Date(Date.now() - EXPORT_RATE_LIMIT_MS) },
        status: { in: ['pending', 'processing', 'ready'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    return recentExport !== null;
  }

  async createExportRequest(userId: string): Promise<ExportRequestItem> {
    const exportRequest = await prisma.dataExportRequest.create({
      data: { userId, status: 'pending' },
    });

    await authServiceSyncClient.syncDataExportRequest({
      id: exportRequest.id,
      userId: exportRequest.userId,
      status: exportRequest.status,
      filePath: exportRequest.filePath ?? null,
      downloadUrl: exportRequest.downloadUrl ?? null,
      expiresAt: exportRequest.expiresAt ?? null,
      error: exportRequest.error ?? null,
      createdAt: exportRequest.createdAt,
      completedAt: exportRequest.completedAt ?? null,
    });

    return {
      id: exportRequest.id,
      status: exportRequest.status,
      createdAt: exportRequest.createdAt.toISOString(),
    };
  }

  async runExportJob(exportId: string, userId: string): Promise<void> {
    const processingRequest = await prisma.dataExportRequest.update({
      where: { id: exportId },
      data: { status: 'processing' },
    });

    if ('id' in (processingRequest as object)) {
      const request = processingRequest as any;
      await authServiceSyncClient.syncDataExportRequest({
        id: request.id,
        userId: request.userId,
        status: request.status,
        filePath: request.filePath ?? null,
        downloadUrl: request.downloadUrl ?? null,
        expiresAt: request.expiresAt ?? null,
        error: request.error ?? null,
        createdAt: request.createdAt,
        completedAt: request.completedAt ?? null,
      });
    }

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

      const readyRequest = await prisma.dataExportRequest.update({
        where: { id: exportId },
        data: {
          status: 'ready',
          filePath,
          downloadUrl: `/me/export/download/${exportId}`,
          expiresAt: new Date(Date.now() + EXPORT_EXPIRES_MS),
          completedAt: new Date(),
        },
      });

      if ('id' in (readyRequest as object)) {
        const request = readyRequest as any;
        await authServiceSyncClient.syncDataExportRequest({
          id: request.id,
          userId: request.userId,
          status: request.status,
          filePath: request.filePath ?? null,
          downloadUrl: request.downloadUrl ?? null,
          expiresAt: request.expiresAt ?? null,
          error: request.error ?? null,
          createdAt: request.createdAt,
          completedAt: request.completedAt ?? null,
        });
      }
    } catch (err) {
      const failedRequest = await prisma.dataExportRequest.update({
        where: { id: exportId },
        data: { status: 'failed', error: err instanceof Error ? err.message : String(err) },
      });

      if ('id' in (failedRequest as object)) {
        const request = failedRequest as any;
        await authServiceSyncClient.syncDataExportRequest({
          id: request.id,
          userId: request.userId,
          status: request.status,
          filePath: request.filePath ?? null,
          downloadUrl: request.downloadUrl ?? null,
          expiresAt: request.expiresAt ?? null,
          error: request.error ?? null,
          createdAt: request.createdAt,
          completedAt: request.completedAt ?? null,
        });
      }
      throw err;
    }
  }

  async listExportRequests(userId: string): Promise<ExportRequestItem[]> {
    const requests = await prisma.dataExportRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return requests.map((r) => ({
      id: r.id,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt?.toISOString(),
      downloadUrl: r.downloadUrl,
      expiresAt: r.expiresAt?.toISOString(),
    }));
  }

  async getExportForDownload(
    id: string,
    userId: string
  ): Promise<
    | { filePath: string; fileName: string }
    | { notFound: true }
    | { notReady: true }
    | { expired: true }
    | { fileNotFound: true }
  > {
    const exportRequest = await prisma.dataExportRequest.findFirst({
      where: { id, userId },
    });

    if (!exportRequest) return { notFound: true };
    if (exportRequest.status !== 'ready') return { notReady: true };
    if (exportRequest.expiresAt && exportRequest.expiresAt < new Date()) return { expired: true };
    if (!exportRequest.filePath || !fs.existsSync(exportRequest.filePath)) return { fileNotFound: true };

    return {
      filePath: exportRequest.filePath,
      fileName: path.basename(exportRequest.filePath),
    };
  }

  async deleteMe(userId: string): Promise<void> {
    const refreshTokenModel = prisma.refreshToken as typeof prisma.refreshToken & {
      findMany?: typeof prisma.refreshToken.findMany;
    };
    const activeTokens = typeof refreshTokenModel.findMany === 'function'
      ? await refreshTokenModel.findMany({
          where: { userId, revoked: false },
          select: { userId: true, tokenHash: true, expiresAt: true },
        })
      : [];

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

    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          password: true,
          termsAcceptedAt: true,
          termsVersion: true,
          deletedAt: true,
          purgeScheduledAt: true,
        },
      });

      if (user) {
        await authServiceSyncClient.syncUser({
          id: user.id,
          email: user.email,
          password: user.password,
          termsAcceptedAt: user.termsAcceptedAt ?? null,
          termsVersion: user.termsVersion ?? null,
          deletedAt: user.deletedAt ?? null,
          purgeScheduledAt: user.purgeScheduledAt ?? null,
        });
      }
    } catch {
      // Best-effort sync: soft delete local state must not fail because of a follow-up read.
    }

    await Promise.all(activeTokens.map((token) => authServiceSyncClient.syncRefreshToken({
      userId: token.userId,
      tokenHash: token.tokenHash,
      expiresAt: token.expiresAt,
      revoked: true,
    })));
  }
}

export const privacyService = new PrivacyService();
