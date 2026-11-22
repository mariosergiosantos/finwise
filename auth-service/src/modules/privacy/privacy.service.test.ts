import fs from 'fs';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userConsent: { findUnique: jest.fn() },
    consentLog: { findMany: jest.fn() },
    dataExportRequest: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn() },
    notificationPreference: { findUnique: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/core-finance-service.client', () => ({
  revokeOpenFinanceConnections: jest.fn(),
}));

// Sem este mock, deleteMe chama o revokeUser real, que dispara o ioredis contra um
// Redis inexistente: o comando falha (e e engolido), mas o ioredis segue
// reconectando para sempre e o Jest nunca encerra — o CI do auth-service ficava
// preso ate o timeout do job.
jest.mock('../../lib/plan-cache', () => ({ clearPlanCache: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../lib/token-revocation', () => ({
  revokeUser: jest.fn(),
}));

jest.mock('../../lib/user-data-domains', () => ({
  defaultUserDataDomains: jest.fn(() => []),
  exportDomain: jest.fn(),
  purgeDomain: jest.fn(),
  cancelBillingSubscription: jest.fn().mockResolvedValue({ cancelled: false }),
  leaveBillingFamilyGroup: jest.fn().mockResolvedValue({ leftGroup: false, dissolvedOwnGroup: false }),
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

import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo } from '../auth/current-plan';
import { PrivacyService } from './privacy.service';
import { revokeOpenFinanceConnections } from '../../lib/core-finance-service.client';
import { revokeUser } from '../../lib/token-revocation';

const mockUserId = 'user-1';
const mockExportId = '11111111-1111-4111-8111-111111111111';

describe('PrivacyService', () => {
  let service: PrivacyService;

  describe('Open Finance', () => {
    beforeEach(() => {
      service = new PrivacyService();
      jest.clearAllMocks();
    });

    it('revoga as conexoes bancarias ao excluir a conta', async () => {
      await service.deleteMe('user-1');

      expect(revokeUser).toHaveBeenCalledWith('user-1');
      expect(revokeOpenFinanceConnections).toHaveBeenCalledWith('user-1');
    });

    it('revoga as conexoes quando o consentimento e retirado', async () => {
      (prisma.userConsent.findUnique as jest.Mock)
        .mockResolvedValueOnce({ openFinance: true })
        .mockResolvedValueOnce({ openFinance: false, updatedAt: new Date() });

      await service.updateConsents('user-1', { openFinance: false }, null, null);

      expect(revokeOpenFinanceConnections).toHaveBeenCalledWith('user-1');
    });

    it('nao revoga ao mudar outro consentimento', async () => {
      (prisma.userConsent.findUnique as jest.Mock)
        .mockResolvedValueOnce({ openFinance: true })
        .mockResolvedValueOnce({ openFinance: true, updatedAt: new Date() });

      await service.updateConsents('user-1', { marketingEmails: true }, null, null);

      expect(revokeOpenFinanceConnections).not.toHaveBeenCalled();
    });

    it('expoe o consentimento de Open Finance, desligado por padrao', async () => {
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValueOnce(null);

      await expect(service.getConsents('user-1')).resolves.toMatchObject({ openFinance: false });
    });

    it('le o consentimento de Open Finance gravado', async () => {
      (prisma.userConsent.findUnique as jest.Mock).mockResolvedValueOnce({
        cookiesFunctional: false,
        cookiesAnalytics: false,
        marketingEmails: false,
        aiProcessing: false,
        openFinance: true,
        updatedAt: new Date(),
      });

      await expect(service.getConsents('user-1')).resolves.toMatchObject({ openFinance: true });
    });
  });


  beforeEach(() => {
    jest.clearAllMocks();
    service = new PrivacyService();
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
      (prisma.notificationPreference.findUnique as jest.Mock).mockResolvedValue({
        userId: mockUserId,
        phoneNumber: '+5511999999999',
        emailEnabled: true,
        smsEnabled: false,
        whatsappEnabled: false,
        pushEnabled: false,
      });
      (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: 'FREE' });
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

    it('includes notificationPreference in the exported payload', async () => {
      setupExportMocks();

      await service.runExportJob(mockExportId, mockUserId);

      expect(prisma.notificationPreference.findUnique).toHaveBeenCalledWith({ where: { userId: mockUserId } });

      const zlib = require('zlib');
      const gzipInput = (zlib.gzip as jest.Mock).mock.calls[0][0].toString('utf-8');
      const exportData = JSON.parse(gzipInput);
      expect(exportData.auth.notificationPreference).toMatchObject({ phoneNumber: '+5511999999999' });
    });
  });
});
