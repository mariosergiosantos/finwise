jest.mock('../../lib/prisma', () => ({
  prisma: { user: { findMany: jest.fn(), deleteMany: jest.fn() }, dataExportRequest: { findMany: jest.fn(), update: jest.fn() } },
}));

const rmSync = jest.fn();
jest.mock('fs', () => ({ __esModule: true, default: { rmSync: (...args: unknown[]) => rmSync(...args) } }));

const mockPurgeDomain = jest.fn();
jest.mock('../../lib/user-data-domains', () => ({
  defaultUserDataDomains: jest.fn(() => []),
  purgeDomain: (...args: unknown[]) => mockPurgeDomain(...args),
}));

import { prisma } from '../../lib/prisma';
import { PurgeService } from './purge.service';

const DOMAINS = [
  { name: 'core-finance-service', baseUrl: 'http://core', kind: 'by-user' as const },
  { name: 'billing-service', baseUrl: 'http://billing', kind: 'by-user' as const },
  { name: 'notification-service', baseUrl: 'http://notif', kind: 'by-recipient' as const },
];

const db = prisma.user as unknown as { findMany: jest.Mock; deleteMany: jest.Mock };
const NOW = new Date('2026-12-15T12:00:00.000Z');

function dueUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    email: 'ana@teste.com',
    notificationPreference: { phoneNumber: '+5511999999999' },
    exportRequests: [{ filePath: '/exports/a.json.gz' }, { filePath: null }],
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  db.findMany.mockResolvedValue([dueUser()]);
  db.deleteMany.mockResolvedValue({ count: 1 });
  mockPurgeDomain.mockResolvedValue({});
});

describe('PurgeService.runDue', () => {
  it('busca as contas excluídas cujo prazo de 30 dias venceu, as mais antigas primeiro', async () => {
    await new PurgeService(DOMAINS).runDue(NOW);

    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { deletedAt: { not: null }, purgeScheduledAt: { lte: NOW } },
      orderBy: { purgeScheduledAt: 'asc' },
      take: 50,
    }));
  });

  it('manda todos os serviços apagarem (com e-mail e telefone para as notificações) e só então apaga o usuário', async () => {
    const order: string[] = [];
    mockPurgeDomain.mockImplementation(async (domain: { name: string }) => { order.push(domain.name); return {}; });
    db.deleteMany.mockImplementation(async () => { order.push('auth'); return { count: 1 }; });

    const result = await new PurgeService(DOMAINS).runDue(NOW);

    expect(result).toEqual({ due: 1, purged: 1, failed: 0 });
    expect(order).toEqual(['core-finance-service', 'billing-service', 'notification-service', 'auth']);
    expect(mockPurgeDomain).toHaveBeenCalledWith(DOMAINS[2], 'u1', ['ana@teste.com', '+5511999999999']);
    expect(db.deleteMany).toHaveBeenCalledWith({ where: { id: 'u1' } });
  });

  it('apaga também os arquivos de exportação dele (que têm todos os dados)', async () => {
    await new PurgeService(DOMAINS).runDue(NOW);

    expect(rmSync).toHaveBeenCalledTimes(1);
    expect(rmSync).toHaveBeenCalledWith('/exports/a.json.gz', { force: true });
  });

  it('se UM serviço falhar, o usuário e os arquivos ficam como estão, para a próxima rodada tentar de novo', async () => {
    mockPurgeDomain.mockImplementation(async (domain: { name: string }) => {
      if (domain.name === 'billing-service') throw new Error('billing-service respondeu 502');
      return {};
    });

    const result = await new PurgeService(DOMAINS).runDue(NOW);

    expect(result).toEqual({ due: 1, purged: 0, failed: 1 });
    expect(db.deleteMany).not.toHaveBeenCalled();
    expect(rmSync).not.toHaveBeenCalled();
  });

  it('um usuário que falha não impede os outros; a rodada seguinte retoma só o que ficou', async () => {
    db.findMany.mockResolvedValue([dueUser({ id: 'u1' }), dueUser({ id: 'u2', email: 'b@teste.com', notificationPreference: null, exportRequests: [] })]);
    mockPurgeDomain.mockImplementation(async (_domain: unknown, userId: string) => {
      if (userId === 'u1') throw new Error('fora do ar');
      return {};
    });

    const result = await new PurgeService(DOMAINS).runDue(NOW);

    expect(result).toEqual({ due: 2, purged: 1, failed: 1 });
    expect(db.deleteMany).toHaveBeenCalledTimes(1);
    expect(db.deleteMany).toHaveBeenCalledWith({ where: { id: 'u2' } });
    // Sem telefone cadastrado, só o e-mail identifica as notificações.
    expect(mockPurgeDomain).toHaveBeenCalledWith(DOMAINS[2], 'u2', ['b@teste.com']);
  });

  it('sem contas vencidas não faz nada', async () => {
    db.findMany.mockResolvedValue([]);

    expect(await new PurgeService(DOMAINS).runDue(NOW)).toEqual({ due: 0, purged: 0, failed: 0 });
    expect(mockPurgeDomain).not.toHaveBeenCalled();
  });

  it('usa a hora atual quando não recebe uma', async () => {
    db.findMany.mockResolvedValue([]);
    await new PurgeService(DOMAINS).runDue();
    expect(db.findMany).toHaveBeenCalled();
  });
});

describe('PurgeService.purgeExpiredExports', () => {
  const exportDb = prisma.dataExportRequest as unknown as { findMany: jest.Mock; update: jest.Mock };

  beforeEach(() => {
    exportDb.findMany.mockReset().mockResolvedValue([]);
    exportDb.update.mockReset().mockResolvedValue({});
    rmSync.mockReset();
  });

  it('busca só pedidos com arquivo e link vencido, os mais antigos primeiro', async () => {
    await new PurgeService(DOMAINS).purgeExpiredExports(NOW);

    expect(exportDb.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { filePath: { not: null }, expiresAt: { lt: NOW } },
      orderBy: { expiresAt: 'asc' },
      take: 100,
    }));
  });

  it('apaga o arquivo do disco e limpa o caminho, mantendo o pedido (conta no limite diário)', async () => {
    exportDb.findMany.mockResolvedValue([
      { id: 'e1', filePath: '/exports/a.json.gz' },
      { id: 'e2', filePath: '/exports/b.json.gz' },
    ]);

    const removed = await new PurgeService(DOMAINS).purgeExpiredExports(NOW);

    expect(removed).toBe(2);
    expect(rmSync).toHaveBeenCalledWith('/exports/a.json.gz', { force: true });
    expect(rmSync).toHaveBeenCalledWith('/exports/b.json.gz', { force: true });
    expect(exportDb.update).toHaveBeenCalledWith({ where: { id: 'e1' }, data: { filePath: null, downloadUrl: null } });
  });

  it('um arquivo que não sai não impede os outros; a rodada seguinte tenta de novo', async () => {
    exportDb.findMany.mockResolvedValue([
      { id: 'e1', filePath: '/exports/a.json.gz' },
      { id: 'e2', filePath: '/exports/b.json.gz' },
    ]);
    rmSync.mockImplementationOnce(() => { throw new Error('EBUSY'); });

    const removed = await new PurgeService(DOMAINS).purgeExpiredExports(NOW);

    expect(removed).toBe(1);
    expect(exportDb.update).toHaveBeenCalledTimes(1);
    expect(exportDb.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'e2' } }));
  });

  it('sem vencidos não faz nada e usa a hora atual quando não recebe uma', async () => {
    const removed = await new PurgeService(DOMAINS).purgeExpiredExports();

    expect(removed).toBe(0);
    expect(rmSync).not.toHaveBeenCalled();
    expect(exportDb.findMany.mock.calls[0][0].where.expiresAt.lt).toBeInstanceOf(Date);
  });
});
