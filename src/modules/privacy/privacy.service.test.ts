import fs from 'fs';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userConsent: { findUnique: jest.fn() },
    consentLog: { findMany: jest.fn() },
    dataExportRequest: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/billing-prisma', () => ({
  billingPrisma: {
    userSubscription: { findUnique: jest.fn() },
    familyMember: { findUnique: jest.fn() },
    familyGroup: { findUnique: jest.fn() },
  },
}));

jest.mock('../auth/current-plan', () => ({
  getCurrentPlanInfo: jest.fn(),
}));

jest.mock('fs', () => ({
  existsSync: jest.fn(),
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
}));

jest.mock('zlib', () => ({
  gzip: jest.fn((_input: any, callback: any) => callback(null, Buffer.from('compressed'))),
}));

import { billingPrisma } from '../../lib/billing-prisma';
import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo } from '../auth/current-plan';
import { PrivacyService } from './privacy.service';

const mockUserId = 'user-1';
const mockExportId = '11111111-1111-4111-8111-111111111111';

describe('PrivacyService', () => {
  let service: PrivacyService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PrivacyService();
  });

  describe('updateConsents', () => {
    it('only creates consent log entries for changed fields', async () => {
      const existing = {
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
        updatedAt: new Date(),
      };

      (prisma.userConsent.findUnique as jest.Mock)
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce({ ...existing, aiProcessing: true, updatedAt: new Date() });

      const mockConsentLog = { createMany: jest.fn().mockResolvedValue({}) };
      (prisma.$transaction as jest.Mock).mockImplementation(async (fn: any) => {
        return fn({
          userConsent: { upsert: jest.fn().mockResolvedValue({}) },
          consentLog: mockConsentLog,
        });
      });

      await service.updateConsents(mockUserId, { aiProcessing: true }, '10.0.0.1', 'TestAgent');

      expect(mockConsentLog.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            field: 'aiProcessing',
            oldValue: 'false',
            newValue: 'true',
            ipAddress: '10.0.0.1',
            userAgent: 'TestAgent',
          }),
        ],
      });
    });

    it('throws when the consent record cannot be reloaded after the upsert', async () => {
      (prisma.userConsent.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);
      (prisma.$transaction as jest.Mock).mockImplementation(async (fn: any) => {
        return fn({
          userConsent: { upsert: jest.fn().mockResolvedValue({}) },
          consentLog: { createMany: jest.fn().mockResolvedValue({}) },
        });
      });

      await expect(service.updateConsents(mockUserId, { aiProcessing: true }, null, null)).rejects.toThrow(
        'Consent record not found after upsert',
      );
    });
  });

  describe('getConsents', () => {
    it('returns all-false defaults when there is no consent row', async () => {
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.getConsents(mockUserId)).resolves.toEqual({
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
      });
    });

    it('returns persisted values when the row exists', async () => {
      const updatedAt = new Date('2026-05-24T12:00:00Z');
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue({
        cookiesFunctional: true,
        cookiesAnalytics: false,
        marketingEmails: true,
        aiProcessing: true,
        updatedAt,
      });

      await expect(service.getConsents(mockUserId)).resolves.toEqual({
        cookiesFunctional: true,
        cookiesAnalytics: false,
        marketingEmails: true,
        aiProcessing: true,
        updatedAt: updatedAt.toISOString(),
      });
    });
  });

  describe('checkExportRateLimit', () => {
    it('returns false when no recent export exists', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.checkExportRateLimit(mockUserId)).resolves.toBe(false);
    });

    it('returns true when a recent export exists', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: mockExportId,
        status: 'ready',
        createdAt: new Date(),
      });

      await expect(service.checkExportRateLimit(mockUserId)).resolves.toBe(true);
    });
  });

  describe('createExportRequest', () => {
    it('returns the created export request with ISO createdAt', async () => {
      const createdAt = new Date('2026-05-24T12:00:00Z');
      (prisma.dataExportRequest.create as jest.Mock).mockResolvedValue({
        id: mockExportId,
        status: 'pending',
        createdAt,
      });

      await expect(service.createExportRequest(mockUserId)).resolves.toEqual({
        id: mockExportId,
        status: 'pending',
        createdAt: createdAt.toISOString(),
      });
    });
  });

  describe('runExportJob', () => {
    function setupExportMocks() {
      (prisma.dataExportRequest.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: mockUserId,
        email: 'test@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        termsAcceptedAt: null,
        termsVersion: null,
        deletedAt: null,
        purgeScheduledAt: null,
        profile: { displayName: 'Test', avatarUrl: null },
      });
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.consentLog.findMany as jest.Mock).mockResolvedValue([]);
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: 'FREE' });
      (billingPrisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
      (billingPrisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
      (billingPrisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
      (fs.mkdirSync as jest.Mock).mockReturnValue(undefined);
      (fs.writeFileSync as jest.Mock).mockReturnValue(undefined);
    }

    it('writes a gzip export and marks it as ready', async () => {
      setupExportMocks();

      await service.runExportJob(mockExportId, mockUserId);

      expect(fs.writeFileSync).toHaveBeenCalled();
      expect(prisma.dataExportRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'ready',
            downloadUrl: `/me/export/download/${mockExportId}`,
            expiresAt: expect.any(Date),
            completedAt: expect.any(Date),
          }),
        }),
      );
    });

    it('marks the export as failed when the aggregation crashes', async () => {
      (prisma.dataExportRequest.update as jest.Mock)
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});
      (prisma.user.findUnique as jest.Mock).mockRejectedValue(new Error('DB connection lost'));

      await expect(service.runExportJob(mockExportId, mockUserId)).rejects.toThrow('DB connection lost');

      expect(prisma.dataExportRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'failed',
            error: 'DB connection lost',
          }),
        }),
      );
    });
  });

  describe('getExportForDownload', () => {
    it('returns notFound when the request does not exist', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.getExportForDownload(mockExportId, mockUserId)).resolves.toEqual({ notFound: true });
    });

    it('returns notReady when the export is not ready', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: mockExportId,
        status: 'processing',
        filePath: null,
        expiresAt: null,
      });

      await expect(service.getExportForDownload(mockExportId, mockUserId)).resolves.toEqual({ notReady: true });
    });

    it('returns expired when the export has expired', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: mockExportId,
        status: 'ready',
        filePath: '/tmp/auth-export.json.gz',
        expiresAt: new Date(Date.now() - 1_000),
      });

      await expect(service.getExportForDownload(mockExportId, mockUserId)).resolves.toEqual({ expired: true });
    });

    it('returns fileNotFound when the file path is missing on disk', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: mockExportId,
        status: 'ready',
        filePath: '/tmp/missing.json.gz',
        expiresAt: new Date(Date.now() + 60_000),
      });
      (fs.existsSync as jest.Mock).mockReturnValue(false);

      await expect(service.getExportForDownload(mockExportId, mockUserId)).resolves.toEqual({ fileNotFound: true });
    });

    it('returns filePath and fileName when the export exists and is valid', async () => {
      const filePath = '/tmp/auth-export.json.gz';
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: mockExportId,
        status: 'ready',
        filePath,
        expiresAt: new Date(Date.now() + 60_000),
      });
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      const result = await service.getExportForDownload(mockExportId, mockUserId);

      expect(result).toEqual({
        filePath,
        fileName: 'auth-export.json.gz',
      });
    });
  });

  describe('listExportRequests', () => {
    it('maps export requests into API payloads', async () => {
      const createdAt = new Date('2026-05-24T10:00:00Z');
      const completedAt = new Date('2026-05-24T10:05:00Z');
      const expiresAt = new Date('2026-05-31T10:05:00Z');
      (prisma.dataExportRequest.findMany as jest.Mock).mockResolvedValue([
        {
          id: mockExportId,
          status: 'ready',
          createdAt,
          completedAt,
          downloadUrl: `/me/export/download/${mockExportId}`,
          expiresAt,
        },
      ]);

      await expect(service.listExportRequests(mockUserId)).resolves.toEqual([
        {
          id: mockExportId,
          status: 'ready',
          createdAt: createdAt.toISOString(),
          completedAt: completedAt.toISOString(),
          downloadUrl: `/me/export/download/${mockExportId}`,
          expiresAt: expiresAt.toISOString(),
        },
      ]);
    });
  });

  describe('getConsentSnapshot', () => {
    it('delegates to getConsents', async () => {
      const spy = jest.spyOn(service, 'getConsents').mockResolvedValue({
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: true,
      });

      await expect(service.getConsentSnapshot(mockUserId)).resolves.toEqual({
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: true,
      });
      expect(spy).toHaveBeenCalledWith(mockUserId);
    });
  });

  describe('deleteMe', () => {
    it('soft-deletes the user and revokes refresh tokens', async () => {
      (prisma.user.update as jest.Mock).mockResolvedValue({});
      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 2 });
      (prisma.$transaction as jest.Mock).mockResolvedValue([{}, { count: 2 }]);

      await service.deleteMe(mockUserId);

      expect(prisma.$transaction).toHaveBeenCalledWith(
        expect.arrayContaining([expect.anything(), expect.anything()]),
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: mockUserId, revoked: false },
        data: { revoked: true },
      });
    });
  });
});
