import { PrivacyService } from './privacy.service';
import { prisma } from '../../lib/prisma';
import fs from 'fs';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userConsent: { findUnique: jest.fn(), upsert: jest.fn() },
    consentLog: { findMany: jest.fn(), createMany: jest.fn() },
    dataExportRequest: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn() },
    transaction: { findMany: jest.fn() },
    budget: { findMany: jest.fn() },
    financing: { findMany: jest.fn() },
    investment: { findMany: jest.fn() },
    importedFile: { findMany: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('fs', () => ({
  existsSync: jest.fn(),
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
}));

jest.mock('zlib', () => ({
  gzip: jest.fn((_input: any, cb: any) => cb(null, Buffer.from('compressed'))),
}));

const MOCK_USER_ID = 'user-1';
const MOCK_EXPORT_ID = '11111111-1111-4111-8111-111111111111';

describe('PrivacyService', () => {
  let service: PrivacyService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PrivacyService();
  });

  // ---------------------------------------------------------------------------
  describe('getConsents', () => {
    it('should return all-false defaults when no consent record exists', async () => {
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.getConsents(MOCK_USER_ID);

      expect(result).toEqual({
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
      });
      expect(result).not.toHaveProperty('updatedAt');
    });

    it('should return stored values with updatedAt ISO string when record exists', async () => {
      const updatedAt = new Date('2026-05-14T10:00:00Z');
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue({
        cookiesFunctional: true,
        cookiesAnalytics: false,
        marketingEmails: true,
        aiProcessing: true,
        updatedAt,
      });

      const result = await service.getConsents(MOCK_USER_ID);

      expect(result).toEqual({
        cookiesFunctional: true,
        cookiesAnalytics: false,
        marketingEmails: true,
        aiProcessing: true,
        updatedAt: updatedAt.toISOString(),
      });
    });
  });

  // ---------------------------------------------------------------------------
  describe('updateConsents', () => {
    it('should not create consent log entries when values have not changed', async () => {
      const existing = {
        cookiesFunctional: true,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
        updatedAt: new Date(),
      };
      (prisma.userConsent.findUnique as jest.Mock)
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce({ ...existing, updatedAt: new Date() });

      const mockConsentLog = { createMany: jest.fn() };
      (prisma.$transaction as jest.Mock).mockImplementation(async (fn: any) => {
        return fn({
          userConsent: { upsert: jest.fn().mockResolvedValue({}) },
          consentLog: mockConsentLog,
        });
      });

      await service.updateConsents(MOCK_USER_ID, { cookiesFunctional: true }, null, null);

      expect(mockConsentLog.createMany).not.toHaveBeenCalled();
    });

    it('should create log entries only for fields that actually changed', async () => {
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

      await service.updateConsents(MOCK_USER_ID, { aiProcessing: true }, '10.0.0.1', 'TestAgent');

      expect(mockConsentLog.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            field: 'aiProcessing',
            oldValue: 'false',
            newValue: 'true',
            ipAddress: '10.0.0.1',
            userAgent: 'TestAgent',
          }),
        ]),
      });
      expect(mockConsentLog.createMany.mock.calls[0][0].data).toHaveLength(1);
    });

    it('should return updated ConsentResponse after upsert', async () => {
      const existing = {
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
        updatedAt: new Date(),
      };
      const updatedAt = new Date();
      (prisma.userConsent.findUnique as jest.Mock)
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce({
          cookiesFunctional: false,
          cookiesAnalytics: false,
          marketingEmails: false,
          aiProcessing: true,
          updatedAt,
        });

      (prisma.$transaction as jest.Mock).mockImplementation(async (fn: any) => {
        return fn({
          userConsent: { upsert: jest.fn().mockResolvedValue({}) },
          consentLog: { createMany: jest.fn().mockResolvedValue({}) },
        });
      });

      const result = await service.updateConsents(MOCK_USER_ID, { aiProcessing: true }, null, null);

      expect(result).toEqual({
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: true,
        updatedAt: updatedAt.toISOString(),
      });
    });
  });

  // ---------------------------------------------------------------------------
  describe('checkExportRateLimit', () => {
    it('should return false when no recent export exists', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.checkExportRateLimit(MOCK_USER_ID);

      expect(result).toBe(false);
    });

    it('should return true when a recent export exists', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'ready',
        createdAt: new Date(),
      });

      const result = await service.checkExportRateLimit(MOCK_USER_ID);

      expect(result).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  describe('createExportRequest', () => {
    it('should create and return ExportRequestItem with ISO createdAt', async () => {
      const createdAt = new Date('2026-05-24T12:00:00Z');
      (prisma.dataExportRequest.create as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'pending',
        createdAt,
      });

      const result = await service.createExportRequest(MOCK_USER_ID);

      expect(prisma.dataExportRequest.create).toHaveBeenCalledWith({
        data: { userId: MOCK_USER_ID, status: 'pending' },
      });
      expect(result).toEqual({
        id: MOCK_EXPORT_ID,
        status: 'pending',
        createdAt: createdAt.toISOString(),
      });
    });
  });

  // ---------------------------------------------------------------------------
  describe('runExportJob', () => {
    function setupExportMocks() {
      (prisma.dataExportRequest.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: MOCK_USER_ID,
        email: 'test@example.com',
        createdAt: new Date(),
        updatedAt: new Date(),
        termsAcceptedAt: null,
        termsVersion: null,
        profile: { displayName: 'Test', avatarUrl: null },
      });
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.budget.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.importedFile.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.consentLog.findMany as jest.Mock).mockResolvedValue([]);
      (fs.mkdirSync as jest.Mock).mockReturnValue(undefined);
      (fs.writeFileSync as jest.Mock).mockReturnValue(undefined);
    }

    it('should process export job and mark status as ready', async () => {
      setupExportMocks();

      await service.runExportJob(MOCK_EXPORT_ID, MOCK_USER_ID);

      expect(prisma.dataExportRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'processing' }) })
      );
      expect(fs.writeFileSync).toHaveBeenCalled();
      expect(prisma.dataExportRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'ready',
            downloadUrl: `/me/export/download/${MOCK_EXPORT_ID}`,
            expiresAt: expect.any(Date),
            completedAt: expect.any(Date),
          }),
        })
      );
    });

    it('should mark export as failed and re-throw when an error occurs', async () => {
      (prisma.dataExportRequest.update as jest.Mock)
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({});
      (prisma.user.findUnique as jest.Mock).mockRejectedValue(new Error('DB connection lost'));

      await expect(service.runExportJob(MOCK_EXPORT_ID, MOCK_USER_ID)).rejects.toThrow('DB connection lost');

      expect(prisma.dataExportRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'failed', error: 'DB connection lost' }),
        })
      );
    });
  });

  // ---------------------------------------------------------------------------
  describe('listExportRequests', () => {
    it('should return list of ExportRequestItems with ISO date strings', async () => {
      const createdAt = new Date('2026-05-14T10:00:00Z');
      const completedAt = new Date('2026-05-14T10:05:00Z');
      const expiresAt = new Date('2026-05-21T10:05:00Z');
      (prisma.dataExportRequest.findMany as jest.Mock).mockResolvedValue([
        {
          id: MOCK_EXPORT_ID,
          status: 'ready',
          createdAt,
          completedAt,
          downloadUrl: `/me/export/download/${MOCK_EXPORT_ID}`,
          expiresAt,
        },
      ]);

      const result = await service.listExportRequests(MOCK_USER_ID);

      expect(result).toEqual([
        {
          id: MOCK_EXPORT_ID,
          status: 'ready',
          createdAt: createdAt.toISOString(),
          completedAt: completedAt.toISOString(),
          downloadUrl: `/me/export/download/${MOCK_EXPORT_ID}`,
          expiresAt: expiresAt.toISOString(),
        },
      ]);
    });

    it('should return empty array when no requests exist', async () => {
      (prisma.dataExportRequest.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.listExportRequests(MOCK_USER_ID);

      expect(result).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  describe('getExportForDownload', () => {
    it('should return notFound when export request does not exist', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.getExportForDownload(MOCK_EXPORT_ID, MOCK_USER_ID);

      expect(result).toEqual({ notFound: true });
    });

    it('should return notReady when export status is not ready', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'processing',
        filePath: null,
        expiresAt: null,
      });

      const result = await service.getExportForDownload(MOCK_EXPORT_ID, MOCK_USER_ID);

      expect(result).toEqual({ notReady: true });
    });

    it('should return expired when expiresAt is in the past', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'ready',
        filePath: '/tmp/export.json.gz',
        expiresAt: new Date(Date.now() - 1000),
      });

      const result = await service.getExportForDownload(MOCK_EXPORT_ID, MOCK_USER_ID);

      expect(result).toEqual({ expired: true });
    });

    it('should return fileNotFound when file does not exist on disk', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'ready',
        filePath: '/tmp/missing.json.gz',
        expiresAt: new Date(Date.now() + 1000),
      });
      (fs.existsSync as jest.Mock).mockReturnValue(false);

      const result = await service.getExportForDownload(MOCK_EXPORT_ID, MOCK_USER_ID);

      expect(result).toEqual({ fileNotFound: true });
    });

    it('should return filePath and fileName when export is valid and file exists', async () => {
      const filePath = '/tmp/finwise-exports/export-user1-exp1.json.gz';
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'ready',
        filePath,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      const result = await service.getExportForDownload(MOCK_EXPORT_ID, MOCK_USER_ID);

      expect(result).toEqual({
        filePath,
        fileName: 'export-user1-exp1.json.gz',
      });
    });
  });

  // ---------------------------------------------------------------------------
  describe('deleteMe', () => {
    it('should call $transaction with user soft-delete and refreshToken revocation', async () => {
      (prisma.user.update as jest.Mock).mockResolvedValue({});
      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 2 });
      (prisma.$transaction as jest.Mock).mockResolvedValue([{}, { count: 2 }]);

      await service.deleteMe(MOCK_USER_ID);

      expect(prisma.$transaction).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.anything(),
          expect.anything(),
        ])
      );
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: MOCK_USER_ID },
          data: expect.objectContaining({
            deletedAt: expect.any(Date),
            purgeScheduledAt: expect.any(Date),
          }),
        })
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: MOCK_USER_ID, revoked: false },
        data: { revoked: true },
      });
    });
  });
});
