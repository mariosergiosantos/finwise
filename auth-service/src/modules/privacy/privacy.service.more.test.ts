import fs from 'fs';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userConsent: { findUnique: jest.fn() },
    consentLog: { findMany: jest.fn(), createMany: jest.fn() },
    dataExportRequest: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn() },
    notificationPreference: { findUnique: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/user-data-domains', () => ({
  defaultUserDataDomains: jest.fn(() => []),
  exportDomain: jest.fn(),
  purgeDomain: jest.fn(),
  cancelBillingSubscription: jest.fn().mockResolvedValue({ cancelled: false }),
  leaveBillingFamilyGroup: jest.fn().mockResolvedValue({ leftGroup: false, dissolvedOwnGroup: false }),
}));

jest.mock('../auth/current-plan', () => ({ getCurrentPlanInfo: jest.fn() }));

jest.mock('../../lib/token-revocation', () => ({ revokeUser: jest.fn() }));
jest.mock('../../lib/plan-cache', () => ({ clearPlanCache: jest.fn().mockResolvedValue(undefined) }));

jest.mock('fs', () => ({ existsSync: jest.fn(), mkdirSync: jest.fn(), writeFileSync: jest.fn() }));

jest.mock('zlib', () => ({ gzip: jest.fn((_i: any, cb: any) => cb(null, Buffer.from('z'))) }));

import { prisma } from '../../lib/prisma';
import { getCurrentPlanInfo } from '../auth/current-plan';
import { revokeUser } from '../../lib/token-revocation';
import { PrivacyService } from './privacy.service';

const service = new PrivacyService();
const txUpsert = jest.fn();
const txCreateMany = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (prisma.$transaction as jest.Mock).mockImplementation(async (arg: any) => {
    if (typeof arg === 'function') {
      return arg({ userConsent: { upsert: txUpsert }, consentLog: { createMany: txCreateMany } });
    }
    return Promise.all(arg);
  });
});

describe('getConsents', () => {
  it('retorna todos false quando não há registro', async () => {
    (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);
    expect(await service.getConsents('u1')).toEqual({
      cookiesFunctional: false, cookiesAnalytics: false, marketingEmails: false, aiProcessing: false,
        openFinance: false,
    });
  });

  it('retorna consentimentos com updatedAt quando existe', async () => {
    (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue({
      cookiesFunctional: true, cookiesAnalytics: false, marketingEmails: true, aiProcessing: true,
      updatedAt: new Date('2026-05-29T00:00:00.000Z'),
    });
    const result = await service.getConsents('u1');
    expect(result).toMatchObject({ cookiesFunctional: true, aiProcessing: true });
    expect(result.updatedAt).toBe('2026-05-29T00:00:00.000Z');
  });

  it('getConsentSnapshot delega para getConsents', async () => {
    (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);
    expect(await service.getConsentSnapshot('u1')).toMatchObject({ aiProcessing: false });
  });
});

describe('updateConsents', () => {
  it('persiste mudanças e cria logs apenas para campos alterados', async () => {
    (prisma.userConsent.findUnique as jest.Mock)
      .mockResolvedValueOnce({ cookiesFunctional: false, cookiesAnalytics: false, marketingEmails: false, aiProcessing: false })
      .mockResolvedValueOnce({ cookiesFunctional: true, cookiesAnalytics: false, marketingEmails: false, aiProcessing: false, updatedAt: new Date('2026-05-29T00:00:00.000Z') });

    const result = await service.updateConsents('u1', { cookiesFunctional: true }, '1.1.1.1', 'ua');

    expect(txUpsert).toHaveBeenCalled();
    expect(txCreateMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ field: 'cookiesFunctional', oldValue: 'false', newValue: 'true' })] });
    expect(result.cookiesFunctional).toBe(true);
  });

  it('não cria logs quando valores não mudam', async () => {
    (prisma.userConsent.findUnique as jest.Mock)
      .mockResolvedValueOnce({ cookiesFunctional: true, cookiesAnalytics: false, marketingEmails: false, aiProcessing: false })
      .mockResolvedValueOnce({ cookiesFunctional: true, cookiesAnalytics: false, marketingEmails: false, aiProcessing: false, updatedAt: new Date() });

    await service.updateConsents('u1', { cookiesFunctional: true }, null, null);
    expect(txCreateMany).not.toHaveBeenCalled();
  });

  it('lança erro quando registro não existe após upsert', async () => {
    (prisma.userConsent.findUnique as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    await expect(service.updateConsents('u1', { aiProcessing: true }, null, null)).rejects.toThrow('Consent record not found after upsert');
  });
});

describe('checkExportRateLimit', () => {
  it('true quando há export recente', async () => {
    (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({ id: 'e1' });
    expect(await service.checkExportRateLimit('u1')).toBe(true);
  });

  it('false quando não há export recente', async () => {
    (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue(null);
    expect(await service.checkExportRateLimit('u1')).toBe(false);
  });
});

describe('createExportRequest', () => {
  it('cria com status pending', async () => {
    (prisma.dataExportRequest.create as jest.Mock).mockResolvedValue({ id: 'e1', status: 'pending', createdAt: new Date('2026-05-29T00:00:00.000Z') });
    const result = await service.createExportRequest('u1');
    expect(result).toEqual({ id: 'e1', status: 'pending', createdAt: '2026-05-29T00:00:00.000Z' });
  });
});

describe('runExportJob - falha', () => {
  it('marca como failed e relança o erro', async () => {
    (prisma.dataExportRequest.update as jest.Mock).mockResolvedValue({});
    (prisma.user.findUnique as jest.Mock).mockRejectedValue(new Error('db boom'));
    (prisma.userConsent.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.consentLog.findMany as jest.Mock).mockResolvedValue([]);
    (getCurrentPlanInfo as jest.Mock).mockResolvedValue({ effectivePlanType: 'FREE' });

    await expect(service.runExportJob('e1', 'u1')).rejects.toThrow('db boom');
    expect(prisma.dataExportRequest.update).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'failed', error: 'db boom' }),
    }));
  });
});

describe('listExportRequests', () => {
  it('mapeia requests com datas opcionais', async () => {
    (prisma.dataExportRequest.findMany as jest.Mock).mockResolvedValue([
      { id: 'e1', status: 'ready', createdAt: new Date('2026-05-29T00:00:00.000Z'), completedAt: new Date('2026-05-29T01:00:00.000Z'), downloadUrl: '/dl', expiresAt: new Date('2026-06-05T00:00:00.000Z') },
      { id: 'e2', status: 'pending', createdAt: new Date('2026-05-29T00:00:00.000Z'), completedAt: null, downloadUrl: null, expiresAt: null },
    ]);
    const result = await service.listExportRequests('u1');
    expect(result[0].completedAt).toBe('2026-05-29T01:00:00.000Z');
    expect(result[1].completedAt).toBeUndefined();
    expect(result[1].expiresAt).toBeUndefined();
  });
});

describe('getExportForDownload', () => {
  it('notFound quando inexistente', async () => {
    (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue(null);
    expect(await service.getExportForDownload('e1', 'u1')).toEqual({ notFound: true });
  });

  it('notReady quando status != ready', async () => {
    (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({ status: 'pending' });
    expect(await service.getExportForDownload('e1', 'u1')).toEqual({ notReady: true });
  });

  it('expired quando expiresAt no passado', async () => {
    (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({ status: 'ready', expiresAt: new Date(Date.now() - 1000) });
    expect(await service.getExportForDownload('e1', 'u1')).toEqual({ expired: true });
  });

  it('fileNotFound quando arquivo não existe', async () => {
    (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({ status: 'ready', expiresAt: null, filePath: '/tmp/x.gz' });
    (fs.existsSync as jest.Mock).mockReturnValue(false);
    expect(await service.getExportForDownload('e1', 'u1')).toEqual({ fileNotFound: true });
  });

  it('retorna filePath e fileName quando válido', async () => {
    (prisma.dataExportRequest.findFirst as jest.Mock).mockResolvedValue({ status: 'ready', expiresAt: new Date(Date.now() + 100000), filePath: '/tmp/export-abc.json.gz' });
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    const result = await service.getExportForDownload('e1', 'u1');
    expect(result).toEqual({ filePath: '/tmp/export-abc.json.gz', fileName: 'export-abc.json.gz' });
  });
});

describe('deleteMe', () => {
  it('marca deletedAt/purgeScheduledAt e revoga refresh tokens', async () => {
    (prisma.user.update as jest.Mock).mockReturnValue('u-update');
    (prisma.refreshToken.updateMany as jest.Mock).mockReturnValue('rt-update');
    await service.deleteMe('u1');
    expect(prisma.$transaction).toHaveBeenCalledWith(['u-update', 'rt-update']);
  });

  it('revoga o access token em curso via Redis (achado 7)', async () => {
    (prisma.user.update as jest.Mock).mockReturnValue('u-update');
    (prisma.refreshToken.updateMany as jest.Mock).mockReturnValue('rt-update');
    await service.deleteMe('u1');
    expect(revokeUser).toHaveBeenCalledWith('u1');
  });
});
