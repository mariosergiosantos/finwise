import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import zlib from 'zlib';
import { env } from '../../config/env';
import { revokeOpenFinanceConnections } from '../../lib/core-finance-service.client';
import { prisma } from '../../lib/prisma';
import { createServiceLogger } from '../../lib/logger-instance';
import { clearPlanCache } from '../../lib/plan-cache';
import { cancelBillingSubscription, defaultUserDataDomains, exportDomain, leaveBillingFamilyGroup, type UserDataDomain } from '../../lib/user-data-domains';
import { getCurrentPlanInfo } from '../auth/current-plan';
import { revokeUser } from '../../lib/token-revocation';
import { resolveExportDir } from './resolve-export-dir';

const logger = createServiceLogger('PrivacyService');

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

/** Falha de exportacao: um pacote incompleto nunca e entregue como se fosse completo. */
function exportFailed(domainNames: string[]): Error {
  return new Error(`Nao foi possivel reunir os dados de: ${domainNames.join(', ')}.`);
}

export class PrivacyService {
  constructor(private readonly domains: UserDataDomain[] = defaultUserDataDomains()) {}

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

      // Os demais servicos guardam o grosso dos dados (transacoes, contas, investimentos...). A
      // exportacao so e valida se TODOS responderem: se algum falhar, o pedido falha e a pessoa
      // pode pedir de novo (so pedidos pendentes ou prontos contam no limite de 24h).
      const recipients = [user?.email, notificationPreference?.phoneNumber].filter((value): value is string => Boolean(value));
      const domainResults = await Promise.allSettled(this.domains.map((domain) => exportDomain(domain, userId, recipients)));
      const failedDomains = this.domains.filter((_, index) => domainResults[index].status === 'rejected').map((domain) => domain.name);

      if (failedDomains.length > 0) {
        throw exportFailed(failedDomains);
      }

      const domainData = Object.fromEntries(
        this.domains.map((domain, index) => [domain.name, (domainResults[index] as PromiseFulfilledResult<unknown>).value]),
      );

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
        // Dados de cada servico, sob o nome dele.
        domains: domainData,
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
    // A cobranca para ANTES da conta ser marcada como excluida. Se o gateway ou o billing nao
    // responderem, a exclusao nao acontece e a pessoa e avisada: bem melhor que "excluir" e
    // continuar cobrando por 30 dias, ate o apagamento definitivo.
    try {
      await cancelBillingSubscription(userId);
    } catch (error) {
      logger.error({ userId, error: error instanceof Error ? error.message : String(error) }, 'Falha ao cancelar a assinatura ao excluir a conta');
      throw Object.assign(
        new Error('Não foi possível cancelar a sua assinatura agora, então a conta não foi excluída. Tente novamente em instantes.'),
        { statusCode: 503 },
      );
    }

    // AUTH-04: sai do grupo familiar agora, nao so no purge. Mesma regra: se falhar, a conta
    // nao e excluida (a chamada e idempotente, entao tentar de novo e seguro).
    try {
      const left = await leaveBillingFamilyGroup(userId);
      if (left.endpointMissing) {
        logger.warn({ userId }, 'Billing sem a rota leave-family (versao antiga): exclusao da conta segue sem sair do grupo agora');
      }
    } catch (error) {
      logger.error({ userId, error: error instanceof Error ? error.message : String(error) }, 'Falha ao sair do grupo familiar ao excluir a conta');
      throw Object.assign(
        new Error('Não foi possível remover você do grupo familiar agora, então a conta não foi excluída. Tente novamente em instantes.'),
        { statusCode: 503 },
      );
    }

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
    // LGPD: o ultimo plano conhecido (auth:plan:last:{userId}, TTL 24h) e dado da pessoa no Redis e
    // sai agora, nao so quando expirar. Melhor esforco: o TTL cobre uma falha do Redis aqui.
    try {
      await clearPlanCache(userId);
    } catch (error) {
      logger.warn({ userId, error: error instanceof Error ? error.message : String(error) }, 'Falha ao limpar o cache de plano ao excluir a conta');
    }
    await revokeOpenFinanceConnections(userId);
  }
}

export const privacyService = new PrivacyService();
