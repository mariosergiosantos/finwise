import fs from 'fs';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    userConsent: { findUnique: jest.fn() },
    consentLog: { findMany: jest.fn() },
    dataExportRequest: { update: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn() },
    notificationPreference: { findUnique: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/core-finance-service.client', () => ({ revokeOpenFinanceConnections: jest.fn() }));
jest.mock('../../lib/token-revocation', () => ({ revokeUser: jest.fn() }));
jest.mock('../../lib/plan-cache', () => ({ clearPlanCache: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../auth/current-plan', () => ({ getCurrentPlanInfo: jest.fn().mockResolvedValue({ planType: 'PRO' }) }));
jest.mock('fs', () => ({ existsSync: jest.fn(), mkdirSync: jest.fn(), writeFileSync: jest.fn() }));

let writtenPayload = '';
jest.mock('zlib', () => ({
  gzip: jest.fn((input: Buffer, callback: (error: null, result: Buffer) => void) => {
    writtenPayload = input.toString('utf8');
    callback(null, Buffer.from('z'));
  }),
}));

const mockExportDomain = jest.fn();
const mockCancel = jest.fn();
const mockLeaveFamily = jest.fn();
jest.mock('../../lib/user-data-domains', () => ({
  defaultUserDataDomains: jest.fn(() => []),
  exportDomain: (...args: unknown[]) => mockExportDomain(...args),
  purgeDomain: jest.fn(),
  cancelBillingSubscription: (...args: unknown[]) => mockCancel(...args),
  leaveBillingFamilyGroup: (...args: unknown[]) => mockLeaveFamily(...args),
}));

import { prisma } from '../../lib/prisma';
import { revokeOpenFinanceConnections } from '../../lib/core-finance-service.client';
import { revokeUser } from '../../lib/token-revocation';
import { clearPlanCache } from '../../lib/plan-cache';
import { ContextualLogger } from '../../lib/logger';
import { PrivacyService } from './privacy.service';

const DOMAINS = [
  { name: 'core-finance-service', baseUrl: 'http://core', kind: 'by-user' as const },
  { name: 'billing-service', baseUrl: 'http://billing', kind: 'by-user' as const },
  { name: 'notification-service', baseUrl: 'http://notif', kind: 'by-recipient' as const },
];

const db = prisma as unknown as {
  user: { findUnique: jest.Mock; update: jest.Mock };
  notificationPreference: { findUnique: jest.Mock };
  dataExportRequest: { update: jest.Mock };
  userConsent: { findUnique: jest.Mock };
  consentLog: { findMany: jest.Mock };
  $transaction: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
  writtenPayload = '';
  db.user.findUnique.mockResolvedValue({ id: 'u1', email: 'ana@teste.com' });
  db.notificationPreference.findUnique.mockResolvedValue({ phoneNumber: '+5511999999999' });
  db.userConsent.findUnique.mockResolvedValue(null);
  db.consentLog.findMany.mockResolvedValue([]);
  db.dataExportRequest.update.mockResolvedValue({});
  db.$transaction.mockResolvedValue([]);
  mockExportDomain.mockImplementation(async (domain: { name: string }) => ({ owned: `dados de ${domain.name}` }));
  mockCancel.mockResolvedValue({ cancelled: true });
  mockLeaveFamily.mockResolvedValue({ leftGroup: false, dissolvedOwnGroup: false });
});

describe('PrivacyService.runExportJob — exportação federada', () => {
  it('reúne os dados de todos os serviços sob o nome de cada um, no pacote', async () => {
    const service = new PrivacyService(DOMAINS);

    await service.runExportJob('export-1', 'u1');

    const exported = JSON.parse(writtenPayload);
    expect(Object.keys(exported.domains)).toEqual(['core-finance-service', 'billing-service', 'notification-service']);
    expect(exported.domains['billing-service']).toEqual({ owned: 'dados de billing-service' });
    // O marcador antigo ("dominios pendentes") não existe mais: o pacote é completo.
    expect(exported).not.toHaveProperty('pendingFederatedDomains');
    expect(db.dataExportRequest.update).toHaveBeenLastCalledWith({
      where: { id: 'export-1' },
      data: expect.objectContaining({ status: 'ready' }),
    });
    expect(fs.writeFileSync).toHaveBeenCalled();
  });

  it('pede os dados de cada serviço com o id do usuário e os destinatários (e-mail e telefone)', async () => {
    await new PrivacyService(DOMAINS).runExportJob('export-1', 'u1');

    for (const domain of DOMAINS) {
      expect(mockExportDomain).toHaveBeenCalledWith(domain, 'u1', ['ana@teste.com', '+5511999999999']);
    }
  });

  it('sem telefone cadastrado, só o e-mail é destinatário', async () => {
    db.notificationPreference.findUnique.mockResolvedValue(null);

    await new PrivacyService(DOMAINS).runExportJob('export-1', 'u1');

    expect(mockExportDomain).toHaveBeenCalledWith(DOMAINS[0], 'u1', ['ana@teste.com']);
  });

  it('se UM serviço falhar, o pedido falha e nenhum pacote incompleto é gravado', async () => {
    mockExportDomain.mockImplementation(async (domain: { name: string }) => {
      if (domain.name === 'billing-service') throw new Error('billing-service respondeu 503');
      return {};
    });

    await expect(new PrivacyService(DOMAINS).runExportJob('export-1', 'u1')).rejects.toThrow('billing-service');

    expect(fs.writeFileSync).not.toHaveBeenCalled();
    expect(db.dataExportRequest.update).toHaveBeenLastCalledWith({
      where: { id: 'export-1' },
      data: { status: 'failed', error: expect.stringContaining('billing-service') },
    });
  });

  it('lista todos os serviços que falharam', async () => {
    mockExportDomain.mockRejectedValue(new Error('fora do ar'));

    await expect(new PrivacyService(DOMAINS).runExportJob('export-1', 'u1')).rejects.toThrow(
      'core-finance-service, billing-service, notification-service',
    );
  });
});

describe('PrivacyService.deleteMe — cobrança', () => {
  it('cancela a assinatura ANTES de marcar a conta como excluída', async () => {
    const order: string[] = [];
    mockCancel.mockImplementation(async () => { order.push('cancela'); return { cancelled: true }; });
    db.$transaction.mockImplementation(async () => { order.push('exclui'); return []; });

    await new PrivacyService(DOMAINS).deleteMe('u1');

    expect(order).toEqual(['cancela', 'exclui']);
    expect(mockCancel).toHaveBeenCalledWith('u1');
    expect(revokeUser).toHaveBeenCalledWith('u1');
    expect(revokeOpenFinanceConnections).toHaveBeenCalledWith('u1');
  });

  it('se o cancelamento falhar, a conta NÃO é excluída e a pessoa recebe um aviso claro (503)', async () => {
    mockCancel.mockRejectedValue(new Error('billing-service respondeu 502'));

    await expect(new PrivacyService(DOMAINS).deleteMe('u1')).rejects.toMatchObject({
      statusCode: 503,
      message: expect.stringContaining('a conta não foi excluída'),
    });

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(revokeUser).not.toHaveBeenCalled();
  });

  // AUTH-04: a pessoa sai do grupo familiar na exclusao, nao so no purge (30 dias depois).
  it('tira a pessoa do grupo familiar depois de cancelar a cobrança e ANTES de marcar a conta como excluída', async () => {
    const order: string[] = [];
    mockCancel.mockImplementation(async () => { order.push('cancela'); return { cancelled: false }; });
    mockLeaveFamily.mockImplementation(async () => { order.push('sai-do-grupo'); return {}; });
    db.$transaction.mockImplementation(async () => { order.push('exclui'); return []; });

    await new PrivacyService(DOMAINS).deleteMe('u1');

    expect(order).toEqual(['cancela', 'sai-do-grupo', 'exclui']);
    expect(mockLeaveFamily).toHaveBeenCalledWith('u1');
  });

  it('se o billing não conseguir tirar a pessoa do grupo, a conta NÃO é excluída (503) e dá para tentar de novo', async () => {
    mockLeaveFamily.mockRejectedValue(new Error('billing-service respondeu 502'));

    await expect(new PrivacyService(DOMAINS).deleteMe('u1')).rejects.toMatchObject({
      statusCode: 503,
      message: expect.stringContaining('grupo familiar'),
    });

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(revokeUser).not.toHaveBeenCalled();
  });

  it('apaga o ultimo plano conhecido do Redis (auth:plan:last) ao excluir a conta (LGPD)', async () => {
    await new PrivacyService(DOMAINS).deleteMe('u1');

    expect(clearPlanCache).toHaveBeenCalledWith('u1');
  });

  it('falha ao limpar o cache de plano nao desfaz a exclusao (TTL de 24h ja o expira)', async () => {
    (clearPlanCache as jest.Mock).mockRejectedValueOnce(new Error('redis fora'));

    await expect(new PrivacyService(DOMAINS).deleteMe('u1')).resolves.toBeUndefined();

    expect(revokeOpenFinanceConnections).toHaveBeenCalledWith('u1');
  });

  it('billing antigo (rota leave-family inexistente) não bloqueia a exclusão da conta', async () => {
    mockLeaveFamily.mockResolvedValue({ leftGroup: false, dissolvedOwnGroup: false, endpointMissing: true });

    const warn = jest.spyOn(ContextualLogger.prototype, 'warn').mockImplementation(() => undefined);

    await new PrivacyService(DOMAINS).deleteMe('u1');

    expect(db.$transaction).toHaveBeenCalled();
    expect(revokeUser).toHaveBeenCalledWith('u1');
    expect(warn).toHaveBeenCalledWith({ userId: 'u1' }, expect.stringContaining('leave-family'));
    warn.mockRestore();
  });

  it('mensagem de erro sem Error também é tratada', async () => {
    mockCancel.mockRejectedValue('gateway fora');

    await expect(new PrivacyService(DOMAINS).deleteMe('u1')).rejects.toMatchObject({ statusCode: 503 });
  });
});
