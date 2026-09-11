import { PrivacyController } from './privacy.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import fs from 'fs';

jest.mock('./privacy.service', () => ({
  privacyService: {
    getConsents: jest.fn(),
    updateConsents: jest.fn(),
    checkExportRateLimit: jest.fn(),
    createExportRequest: jest.fn(),
    runExportJob: jest.fn(),
    listExportRequests: jest.fn(),
    getExportForDownload: jest.fn(),
    deleteMe: jest.fn(),
  },
}));

jest.mock('fs', () => ({
  createReadStream: jest.fn(),
}));

jest.mock('../../lib/logger-instance', () => ({
  getLogger: jest.fn().mockReturnValue({ error: jest.fn() }),
}));

import { privacyService } from './privacy.service';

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
      const defaultConsents = {
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
      };
      (privacyService.getConsents as jest.Mock).mockResolvedValue(defaultConsents);

      await PrivacyController.getConsents(mockRequest, mockReply);

      expect(privacyService.getConsents).toHaveBeenCalledWith(MOCK_USER_ID);
      expect(mockReply.send).toHaveBeenCalledWith(defaultConsents);
    });

    it('should return stored consent values when record exists', async () => {
      const consentWithDate = {
        cookiesFunctional: true,
        cookiesAnalytics: false,
        marketingEmails: true,
        aiProcessing: true,
        updatedAt: '2026-05-14T10:00:00.000Z',
      };
      (privacyService.getConsents as jest.Mock).mockResolvedValue(consentWithDate);

      await PrivacyController.getConsents(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith(consentWithDate);
    });
  });

  // ---------------------------------------------------------------------------
  describe('updateConsents', () => {
    it('should pass userId, updates, ip and userAgent to service and send result', async () => {
      mockRequest.body = { aiProcessing: true, cookiesFunctional: true };
      const updatedConsents = {
        cookiesFunctional: true,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: true,
        updatedAt: new Date().toISOString(),
      };
      (privacyService.updateConsents as jest.Mock).mockResolvedValue(updatedConsents);

      await PrivacyController.updateConsents(mockRequest, mockReply);

      expect(privacyService.updateConsents).toHaveBeenCalledWith(
        MOCK_USER_ID,
        { aiProcessing: true, cookiesFunctional: true },
        null,
        null
      );
      expect(mockReply.send).toHaveBeenCalledWith(updatedConsents);
    });

    it('should extract ip and user-agent headers from request', async () => {
      mockRequest.body = { marketingEmails: false };
      mockRequest.ip = '192.168.1.1';
      mockRequest.headers = { 'user-agent': 'Mozilla/5.0' };
      (privacyService.updateConsents as jest.Mock).mockResolvedValue({
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
        updatedAt: new Date().toISOString(),
      });

      await PrivacyController.updateConsents(mockRequest, mockReply);

      expect(privacyService.updateConsents).toHaveBeenCalledWith(
        MOCK_USER_ID,
        { marketingEmails: false },
        '192.168.1.1',
        'Mozilla/5.0'
      );
    });
  });

  // ---------------------------------------------------------------------------
  describe('requestExport', () => {
    it('should return 429 when rate limited', async () => {
      (privacyService.checkExportRateLimit as jest.Mock).mockResolvedValue(true);

      await PrivacyController.requestExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(429);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('24 horas') })
      );
      expect(privacyService.createExportRequest).not.toHaveBeenCalled();
    });

    it('should create export request and return 201 when not rate limited', async () => {
      const exportRequest = {
        id: MOCK_EXPORT_ID,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      (privacyService.checkExportRateLimit as jest.Mock).mockResolvedValue(false);
      (privacyService.createExportRequest as jest.Mock).mockResolvedValue(exportRequest);
      (privacyService.runExportJob as jest.Mock).mockResolvedValue(undefined);

      await PrivacyController.requestExport(mockRequest, mockReply);

      expect(privacyService.checkExportRateLimit).toHaveBeenCalledWith(MOCK_USER_ID);
      expect(privacyService.createExportRequest).toHaveBeenCalledWith(MOCK_USER_ID);
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(exportRequest);
      expect(global.setImmediate).toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  describe('listExportRequests', () => {
    it('should return list of export requests for the user', async () => {
      const exportList = [
        {
          id: MOCK_EXPORT_ID,
          status: 'ready',
          createdAt: '2026-05-14T10:00:00.000Z',
          completedAt: '2026-05-14T10:05:00.000Z',
          downloadUrl: `/me/export/download/${MOCK_EXPORT_ID}`,
          expiresAt: '2026-05-21T10:05:00.000Z',
        },
      ];
      (privacyService.listExportRequests as jest.Mock).mockResolvedValue(exportList);

      await PrivacyController.listExportRequests(mockRequest, mockReply);

      expect(privacyService.listExportRequests).toHaveBeenCalledWith(MOCK_USER_ID);
      expect(mockReply.send).toHaveBeenCalledWith(exportList);
    });

    it('should return empty array when no requests exist', async () => {
      (privacyService.listExportRequests as jest.Mock).mockResolvedValue([]);

      await PrivacyController.listExportRequests(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith([]);
    });
  });

  // ---------------------------------------------------------------------------
  describe('downloadExport', () => {
    beforeEach(() => {
      mockRequest.params = { id: MOCK_EXPORT_ID };
    });

    it('should stream the gzip file when export is ready', async () => {
      const mockStream = { pipe: jest.fn() };
      (fs.createReadStream as jest.Mock).mockReturnValue(mockStream);
      (privacyService.getExportForDownload as jest.Mock).mockResolvedValue({
        filePath: '/tmp/finwise-exports/export-abc.json.gz',
        fileName: 'export-abc.json.gz',
      });

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(privacyService.getExportForDownload).toHaveBeenCalledWith(MOCK_EXPORT_ID, MOCK_USER_ID);
      expect(mockReply.header).toHaveBeenCalledWith('Content-Type', 'application/gzip');
      expect(mockReply.header).toHaveBeenCalledWith(
        'Content-Disposition',
        'attachment; filename="export-abc.json.gz"'
      );
      expect(mockReply.send).toHaveBeenCalledWith(mockStream);
    });

    it('should return 404 when export is not found', async () => {
      (privacyService.getExportForDownload as jest.Mock).mockResolvedValue({ notFound: true });

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Exportação não encontrada.' });
    });

    it('should return 409 when export is not ready yet', async () => {
      (privacyService.getExportForDownload as jest.Mock).mockResolvedValue({ notReady: true });

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(409);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Exportação ainda não está pronta.' });
    });

    it('should return 410 when download link has expired', async () => {
      (privacyService.getExportForDownload as jest.Mock).mockResolvedValue({ expired: true });

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(410);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('expirou') })
      );
    });

    it('should return 404 when file does not exist on disk', async () => {
      (privacyService.getExportForDownload as jest.Mock).mockResolvedValue({ fileNotFound: true });

      await PrivacyController.downloadExport(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Arquivo de exportação não encontrado.' });
    });
  });

  // ---------------------------------------------------------------------------
  describe('deleteMe', () => {
    it('should call service.deleteMe and return 204', async () => {
      (privacyService.deleteMe as jest.Mock).mockResolvedValue(undefined);

      await PrivacyController.deleteMe(mockRequest, mockReply);

      expect(privacyService.deleteMe).toHaveBeenCalledWith(MOCK_USER_ID);
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalled();
    });
  });
});
