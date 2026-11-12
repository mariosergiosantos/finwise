import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import zlib from 'zlib';
import { env } from '../../config/env';
import { revokeOpenFinanceConnections } from '../../lib/core-finance-service.client';
import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo } from '../auth/current-plan';
import { revokeUser } from '../../lib/token-revocation';
import { resolveExportDir } from './resolve-export-dir';

const gzip = promisify(zlib.gzip);

const exportDir = resolveExportDir(env.EXPORT_DIR);
const exportRateLimitMs = 24 * 60 * 60 * 1000;
const exportExpiresMs = 7 * 24 * 60 * 60 * 1000;

const consentFields = ['cookiesFunctional', 'cookiesAnalytics', 'marketingEmails', 'aiProcessing', 'openFinance'] as const;
type ConsentField = (typeof consentFields)[number];

type ConsentResponse = {
  cookiesFunctional: boolean;
  cookiesAnalytics: boolean;
  marketingEmails: boolean;
  aiProcessing: boolean;
  openFinance: boolean;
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
        openFinance: false,
      };
    }

    return {
      cookiesFunctional: consent.cookiesFunctional,
      cookiesAnalytics: consent.cookiesAnalytics,
      marketingEmails: consent.marketingEmails,
      aiProcessing: consent.aiProcessing,
      openFinance: consent.openFinance,
      updatedAt: consent.updatedAt.toISOString(),
    };
  }

  async updateConsents(
    userId: string,
    updates: Partial<Record<ConsentField, boolean>>,
    ipAddress: string | null,
    userAgent: string | null,
  ): Promise<ConsentResponse> {
    const existing = await prisma.userConsent.findUnique({ where: { userId } });
    const current: Record<ConsentField, boolean> = {
      cookiesFunctional: existing?.cookiesFunctional ?? false,
      cookiesAnalytics: existing?.cookiesAnalytics ?? false,
      marketingEmails: existing?.marketingEmails ?? false,
      aiProcessing: existing?.aiProcessing ?? false,
      openFinance: existing?.openFinance ?? false,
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

    for (const field of consentFields) {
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

    if (!updated) {
      throw new Error('Consent record not found after upsert');
    }

    // Retirar o consentimento encerra a coleta no banco, nao so muda uma preferencia.
    if (existing?.openFinance && !updated.openFinance) {
      await revokeOpenFinanceConnections(userId);
    }

    return {
      cookiesFunctional: updated.cookiesFunctional,
      cookiesAnalytics: updated.cookiesAnalytics,
      marketingEmails: updated.marketingEmails,
      aiProcessing: updated.aiProcessing,
      openFinance: updated.openFinance,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async getConsentSnapshot(userId: string) {
    return this.getConsents(userId);
  }

  async checkExportRateLimit(userId: string): Promise<boolean> {
    const recentExport = await prisma.dataExportRequest.findFirst({
      where: {
        userId,
        createdAt: { gte: new Date(Date.now() - exportRateLimitMs) },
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

    return {
      id: exportRequest.id,
      status: exportRequest.status,
      createdAt: exportRequest.createdAt.toISOString(),
    };
  }

  async runExportJob(exportId: string, userId: string): Promise<void> {
    await prisma.dataExportRequest.update({
      where: { id: exportId },
      data: { status: 'processing' },
    });

    try {
      const [user, consents, consentLogs, notificationPreference, currentPlan] =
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
              deletedAt: true,
              purgeScheduledAt: true,
              profile: { select: { displayName: true, avatarUrl: true } },
            },
          }),
          prisma.userConsent.findUnique({ where: { userId } }),
          prisma.consentLog.findMany({ where: { userId }, orderBy: { changedAt: 'desc' } }),
          prisma.notificationPreference.findUnique({ where: { userId } }),
          getCurrentPlanInfo(userId),
        ]);

      const exportData = {
        exportedAt: new Date().toISOString(),
        auth: {
          profile: user,
          consents,
          consentLogs,
          notificationPreference,
        },
        billingSnapshot: {
          currentPlan,
          source: 'billing-service',
        },
        pendingFederatedDomains: ['core-finance-service', 'wealth-service', 'ai-service'],
      };

      const compressed = await gzip(Buffer.from(JSON.stringify(exportData, null, 2), 'utf-8'));
      fs.mkdirSync(exportDir, { recursive: true });

      const fileName = `auth-export-${userId.slice(0, 8)}-${exportId.slice(0, 8)}.json.gz`;
      const filePath = path.join(exportDir, fileName);

      fs.writeFileSync(filePath, compressed);

      await prisma.dataExportRequest.update({
        where: { id: exportId },
        data: {
          status: 'ready',
          filePath,
          downloadUrl: `/me/export/download/${exportId}`,
          expiresAt: new Date(Date.now() + exportExpiresMs),
          completedAt: new Date(),
        },
      });
    } catch (error) {
      await prisma.dataExportRequest.update({
        where: { id: exportId },
        data: { status: 'failed', error: error instanceof Error ? error.message : String(error) },
      });
      throw error;
    }
  }

  async listExportRequests(userId: string): Promise<ExportRequestItem[]> {
    const requests = await prisma.dataExportRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return requests.map((request) => ({
      id: request.id,
      status: request.status,
      createdAt: request.createdAt.toISOString(),
      completedAt: request.completedAt?.toISOString(),
      downloadUrl: request.downloadUrl,
      expiresAt: request.expiresAt?.toISOString(),
    }));
  }

  async getExportForDownload(
    id: string,
    userId: string,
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

    if (!exportRequest) {
      return { notFound: true };
    }

    if (exportRequest.status !== 'ready') {
      return { notReady: true };
    }

    if (exportRequest.expiresAt && exportRequest.expiresAt < new Date()) {
      return { expired: true };
    }

    if (!exportRequest.filePath || !fs.existsSync(exportRequest.filePath)) {
      return { fileNotFound: true };
    }

    return {
      filePath: exportRequest.filePath,
      fileName: path.basename(exportRequest.filePath),
    };
  }

  async deleteMe(userId: string): Promise<void> {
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

    // Achado 7: revoga o access token em curso (ate 15 min de vida), nao so
    // os refresh tokens. Ver src/lib/token-revocation.ts.
    await revokeUser(userId);
    await revokeOpenFinanceConnections(userId);
  }
}

export const privacyService = new PrivacyService();
