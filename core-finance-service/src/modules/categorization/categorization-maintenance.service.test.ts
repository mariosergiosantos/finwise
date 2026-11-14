jest.mock('../../lib/prisma', () => ({
  prisma: { transaction: { findMany: jest.fn(), updateMany: jest.fn() } },
}));
jest.mock('../../lib/auth-service.client', () => ({ getInternalUserConsent: jest.fn() }));
jest.mock('../categories/category.service', () => ({ CategoryService: jest.fn() }));
jest.mock('./transaction-categorizer', () => ({ transactionCategorizer: {} }));

import { prisma } from '../../lib/prisma';
import { CategorizationMaintenanceService } from './categorization-maintenance.service';

const db = prisma as unknown as { transaction: { findMany: jest.Mock; updateMany: jest.Mock; update: jest.Mock } };

function build(over: { consent?: unknown; outputs?: unknown[]; access?: boolean } = {}) {
  const deps = {
    categories: { findAllForCategorization: jest.fn().mockResolvedValue([{ id: 'c', name: 'C', parent_id: null }]) },
    categorizer: {
      categorize: jest.fn().mockResolvedValue(over.outputs ?? []),
      hasAccess: jest.fn().mockResolvedValue(over.access ?? true),
    },
    consent: jest.fn().mockResolvedValue(over.consent === undefined ? { aiProcessing: true } : over.consent),
    now: () => new Date('2026-11-14T12:00:00Z'),
  };
  return { service: new CategorizationMaintenanceService(deps as never), deps };
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('backfillMerchantKeys', () => {
  it('preenche a chave agrupando ids por chave e marca vazio quando não há chave utilizável', async () => {
    db.transaction.findMany.mockResolvedValue([
      { id: 'a', description: 'PAG*Padaria 01/12' },
      { id: 'b', description: 'padaria' },
      { id: 'c', description: '12/05' },
    ]);
    const { service } = build();

    expect(await service.backfillMerchantKeys(500)).toBe(3);

    expect(db.transaction.findMany).toHaveBeenCalledWith({
      where: { merchantKey: null }, orderBy: { id: 'asc' }, select: { id: true, description: true }, take: 500,
    });
    expect(db.transaction.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['a', 'b'] } }, data: { merchantKey: 'padaria' } });
    expect(db.transaction.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['c'] } }, data: { merchantKey: '' } });
  });

  it('nada a fazer sem linhas pendentes', async () => {
    db.transaction.findMany.mockResolvedValue([]);
    expect(await build().service.backfillMerchantKeys()).toBe(0);
    expect(db.transaction.updateMany).not.toHaveBeenCalled();
  });

  it('lote cheio continua do último id na mesma rodada, sem reler o que já foi preenchido', async () => {
    db.transaction.findMany
      .mockResolvedValueOnce([{ id: 'a', description: 'Loja A' }, { id: 'b', description: 'Loja B' }])
      .mockResolvedValueOnce([{ id: 'c', description: 'Loja C' }]);

    expect(await build().service.backfillMerchantKeys(2)).toBe(3);

    expect(db.transaction.findMany.mock.calls[1][0].where).toEqual({ merchantKey: null, id: { gt: 'b' } });
  });

  it('fim da fila zera o cursor: a próxima rodada recomeça do início', async () => {
    const { service } = build();
    db.transaction.findMany.mockResolvedValueOnce([{ id: 'a', description: 'Loja A' }, { id: 'b', description: 'Loja B' }]);
    db.transaction.findMany.mockResolvedValueOnce([]);
    await service.backfillMerchantKeys(2);

    db.transaction.findMany.mockResolvedValueOnce([]);
    await service.backfillMerchantKeys(2);

    expect(db.transaction.findMany.mock.calls[2][0].where).toEqual({ merchantKey: null });
  });
});

describe('categorizeUncategorized', () => {
  const row = { id: 't1', userId: 'u1', description: 'Loja', amount: '12.5', type: 'expense', transactionDate: new Date('2026-11-10') };

  function mockQueries() {
    db.transaction.findMany.mockImplementation(async (args: { distinct?: string[] }) =>
      args.distinct ? [{ userId: 'u1' }] : [row]);
  }

  it('busca só conectadas sem categoria, sem trava e dos últimos 7 dias', async () => {
    db.transaction.findMany.mockResolvedValue([]);
    await build().service.categorizeUncategorized();

    expect(db.transaction.findMany.mock.calls[0][0].where).toEqual({
      source: 'open_finance', categoryId: null, categoryLockedAt: null, createdAt: { gte: new Date('2026-11-07T12:00:00Z') },
    });
  });

  it('categoriza em centavos e grava categoria, origem e confiança', async () => {
    mockQueries();
    db.transaction.updateMany.mockResolvedValue({ count: 1 });
    const { service, deps } = build({ outputs: [{ categoryId: 'c', subCategoryId: 's', categoryName: 'C', confidence: 0.8, source: 'ai' }] });

    expect(await service.categorizeUncategorized()).toBe(1);

    expect(deps.categorizer.categorize.mock.calls[0][1]).toEqual([
      { description: 'Loja', amount: 1250, type: 'expense', date: '2026-11-10' },
    ]);
    // Condicional: não sobrescreve o que o usuário categorizou durante a chamada da IA.
    expect(db.transaction.updateMany).toHaveBeenCalledWith({
      where: { id: 't1', categoryId: null, categoryLockedAt: null },
      data: { categoryId: 'c', subCategoryId: 's', categorySource: 'ai', categoryConfidence: 0.8 },
    });
  });

  it('usuário sem consentimento de IA é ignorado sem chamar a IA', async () => {
    mockQueries();
    const { service, deps } = build({ consent: { aiProcessing: false } });

    expect(await service.categorizeUncategorized()).toBe(0);
    expect(deps.categorizer.categorize).not.toHaveBeenCalled();
  });

  it('não grava quando não há categoria ou origem', async () => {
    mockQueries();
    const { service } = build({ outputs: [{ categoryName: 'Outros', confidence: 0, source: null }] });

    expect(await service.categorizeUncategorized()).toBe(0);
    expect(db.transaction.updateMany).not.toHaveBeenCalled();
  });

  it('linha que o usuário categorizou durante a chamada da IA não conta como atualizada', async () => {
    mockQueries();
    db.transaction.updateMany.mockResolvedValue({ count: 0 });
    const { service } = build({ outputs: [{ categoryId: 'c', categoryName: 'C', confidence: 0.8, source: 'ai' }] });

    expect(await service.categorizeUncategorized()).toBe(0);
  });

  it('usuário sem o recurso é pulado antes de consultar consentimento ou IA', async () => {
    mockQueries();
    const { service, deps } = build({ access: false });

    expect(await service.categorizeUncategorized()).toBe(0);
    expect(deps.consent).not.toHaveBeenCalled();
    expect(deps.categorizer.categorize).not.toHaveBeenCalled();
  });

  it('percorre os usuários em rodízio: lista cheia continua do último, lista curta recomeça', async () => {
    const full = Array.from({ length: 20 }, (_, i) => ({ userId: `u${String(i).padStart(2, '0')}` }));
    db.transaction.findMany
      .mockResolvedValueOnce(full)
      .mockResolvedValue([]); // nenhuma linha por usuário
    const { service } = build();

    await service.categorizeUncategorized();
    db.transaction.findMany.mockReset();
    db.transaction.findMany.mockResolvedValue([]);
    await service.categorizeUncategorized();
    expect(db.transaction.findMany.mock.calls[0][0].where.userId).toEqual({ gt: 'u19' });

    db.transaction.findMany.mockClear();
    await service.categorizeUncategorized();
    expect(db.transaction.findMany.mock.calls[0][0].where.userId).toBeUndefined();
  });

  it('erro de um usuário não impede os demais', async () => {
    mockQueries();
    const { service, deps } = build();
    deps.consent.mockRejectedValue(new Error('auth fora'));

    await expect(service.categorizeUncategorized()).resolves.toBe(0);
  });

  it('runOnce soma as duas tarefas', async () => {
    db.transaction.findMany.mockResolvedValue([]);
    expect(await build().service.runOnce()).toEqual({ keysFilled: 0, categorized: 0 });
  });
});
