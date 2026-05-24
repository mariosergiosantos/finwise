import { PrivacyController, runExportJob } from './privacy.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';
import fs from 'fs';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userConsent: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    consentLog: {
      findMany: jest.fn(),
      createMany: jest.fn(),
    },
    dataExportRequest: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    transaction: {
      findMany: jest.fn(),
    },
    budget: {
      findMany: jest.fn(),
    },
    financing: {
      findMany: jest.fn(),
    },
    investment: {
      findMany: jest.fn(),
    },
    importedFile: {
      findMany: jest.fn(),
    },
    refreshToken: {
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock('fs', () => ({
  existsSync: jest.fn(),
  createReadStream: jest.fn(),
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
}));

jest.mock('../../lib/logger-instance', () => ({
  getLogger: jest.fn().mockReturnValue({ error: jest.fn() }),
}));

const MOCK_EXPORT_ID = '550e8400-e29b-41d4-a716-446655440001';
const MOCK_USER_ID = 'user-1';

describe('PrivacyController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
    mockReply.header = jest.fn().mockReturnThis();
    jest.spyOn(global, 'setImmediate').mockImplementation((() => {}) as any);
  });

  // ---------------------------------------------------------------------------
  describe('getConsents', () => {
    it('should return all-false defaults when no consent record exists', async () => {
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);

      await PrivacyController.getConsents(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith({
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
      });
    });

    it('should return stored consent values when record exists', async () => {
      const updatedAt = new Date('2026-05-14T10:00:00Z');
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue({
        cookiesFunctional: true,
        cookiesAnalytics: false,
        marketingEmails: true,
        aiProcessing: true,
        updatedAt,
      });

      await PrivacyController.getConsents(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith({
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
    it('should upsert consents and return updated state', async () => {
      mockRequest.body = { aiProcessing: true, cookiesFunctional: true };
      (prisma.userConsent.findUnique as jest.Mock)
        .mockResolvedValueOnce(null) // existing
        .mockResolvedValueOnce({
          cookiesFunctional: true,
          cookiesAnalytics: false,
          marketingEmails: false,
          aiProcessing: true,
          updatedAt: new Date(),
        });

      (prisma.$transaction as jest.Mock).mockImplementation(async (fn: any) => {
        return fn({
          userConsent: { upsert: jest.fn().mockResolvedValue({}) },
          consentLog: { createMany: jest.fn().mockResolvedValue({}) },
        });
      });

      await PrivacyController.updateConsents(mockRequest, mockReply);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ aiProcessing: true, cookiesFunctional: true })
      );
    });

    it('should only log entries for fields that actually changed', async () => {
      mockRequest.body = { aiProcessing: true };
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

      await PrivacyController.updateConsents(mockRequest, mockReply);

      const txCall = (prisma.$transaction as jest.Mock).mock.calls[0][0];
      const mockTx = {
        userConsent: { upsert: jest.fn().mockResolvedValue({}) },
        consentLog: mockConsentLog,
      };
      await txCall(mockTx);

      expect(mockConsentLog.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ field: 'aiProcessing', oldValue: 'false', newValue: 'true' }),
        ]),
      });
    });
  });

  // ---------------------------------------------------------------------------
  describe('requestExport', () => {
    it('should create export request and return 201', async () => {
      const createdAt = new Date();
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.dataExportRequest.create as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'pending',
        createdAt,
      });

      await PrivacyController.requestExport(mockRequest, mockReply);

      expect(prisma.dataExportRequest.create).toHaveBeenCalledWith({
        data: { userId: MOCK_USER_ID, status: 'pending' },
      });
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ id: MOCK_EXPORT_ID, status: 'pending' })
      );
      expect(global.setImmediate).toHaveBeenCalled();
    });

    it('should return 429 when a recent export already exists', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'ready',
        createdAt: new Date(),
      });

      await PrivacyController.requestExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(429);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('24 horas') })
      );
      expect(prisma.dataExportRequest.create).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  describe('listExportRequests', () => {
    it('should return list of export requests for the user', async () => {
      const createdAt = new Date('2026-05-14T10:00:00Z');
      const completedAt = new Date('2026-05-14T10:05:00Z');
      (prisma.dataExportRequest.findMany as jest.Mock).mockResolvedValue([
        {
          id: MOCK_EXPORT_ID,
          status: 'ready',
          createdAt,
          completedAt,
          downloadUrl: `/me/export/download/${MOCK_EXPORT_ID}`,
          expiresAt: new Date('2026-05-21T10:05:00Z'),
        },
      ]);

      await PrivacyController.listExportRequests(mockRequest, mockReply);

      expect(prisma.dataExportRequest.findMany).toHaveBeenCalledWith({
        where: { userId: MOCK_USER_ID },
        orderBy: { createdAt: 'desc' },
      });
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            id: MOCK_EXPORT_ID,
            status: 'ready',
            downloadUrl: `/me/export/download/${MOCK_EXPORT_ID}`,
          }),
        ])
      );
    });

    it('should return empty array when no requests exist', async () => {
      (prisma.dataExportRequest.findMany as jest.Mock).mockResolvedValue([]);

      await PrivacyController.listExportRequests(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith([]);
    });
  });

  // ---------------------------------------------------------------------------
  describe('downloadExport', () => {
    beforeEach(() => {
      mockRequest.params = { id: MOCK_EXPORT_ID };
    });

    it('should stream the gzip file when request is ready and not expired', async () => {
      const mockStream = { pipe: jest.fn() };
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.createReadStream as jest.Mock).mockReturnValue(mockStream);
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'ready',
        filePath: '/tmp/finwise-exports/export-abc.json.gz',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(mockReply.header).toHaveBeenCalledWith('Content-Type', 'application/gzip');
      expect(mockReply.send).toHaveBeenCalledWith(mockStream);
    });

    it('should return 404 when export request does not belong to user', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue(null);

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should return 409 when export is not ready yet', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'processing',
        filePath: null,
        expiresAt: null,
      });

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(409);
    });

    it('should return 410 when download link has expired', async () => {
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'ready',
        filePath: '/tmp/export.json.gz',
        expiresAt: new Date(Date.now() - 1000),
      });

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(410);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('expirou') })
      );
    });

    it('should return 404 when file does not exist on disk', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);
      (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_EXPORT_ID,
        status: 'ready',
        filePath: '/tmp/missing.json.gz',
        expiresAt: new Date(Date.now() + 1000),
      });

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
    });
  });

  // ---------------------------------------------------------------------------
  describe('deleteMe', () => {
    it('should soft-delete the user and revoke all refresh tokens', async () => {
      (prisma.user.update as jest.Mock).mockResolvedValue({});
      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 2 });
      (prisma.$transaction as jest.Mock).mockResolvedValue([{}, { count: 2 }]);

      await PrivacyController.deleteMe(mockRequest, mockReply);

      expect(prisma.$transaction).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.anything(), // user.update promise
          expect.anything(), // refreshToken.updateMany promise
        ])
      );
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: MOCK_USER_ID },
          data: expect.objectContaining({ deletedAt: expect.any(Date) }),
        })
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: MOCK_USER_ID, revoked: false },
        data: { revoked: true },
      });
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  describe('runExportJob', () => {
    const EXPORT_ID = '11111111-1111-4111-8111-111111111111';

    function setupExportMocks() {
      (prisma.dataExportRequest.update as jest.Mock).mockResolvedValue({});
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: MOCK_USER_ID, email: 'test@example.com', createdAt: new Date(), updatedAt: new Date(),
        termsAcceptedAt: null, termsVersion: null,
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

    it('should process the export job and mark status as ready', async () => {
      setupExportMocks();

      await runExportJob(EXPORT_ID, MOCK_USER_ID);

      expect(prisma.dataExportRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'processing' }) })
      );
      expect(fs.writeFileSync).toHaveBeenCalled();
      expect(prisma.dataExportRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'ready',
            downloadUrl: `/me/export/download/${EXPORT_ID}`,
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

      await expect(runExportJob(EXPORT_ID, MOCK_USER_ID)).rejects.toThrow('DB connection lost');

      expect(prisma.dataExportRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'failed', error: 'DB connection lost' }),
        })
      );
    });
  });
});
