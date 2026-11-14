jest.mock('../../lib/prisma', () => {
  const model = () => ({ findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 0 }) });
  return {
    prisma: {
      aiInsight: model(), financialInsight: model(), transactionCache: model(), companyIntelligence: model(),
      $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
    },
  };
});

import { prisma } from '../../lib/prisma';
import { UserDataService } from './user-data.service';

const service = new UserDataService();
const db = prisma as unknown as Record<string, { findMany: jest.Mock; deleteMany: jest.Mock }>;
const TABLES = ['aiInsight', 'financialInsight', 'transactionCache', 'companyIntelligence'];

describe('UserDataService', () => {
  it('exporta o que o serviço guarda do usuário, e só dele', async () => {
    db.aiInsight.findMany.mockResolvedValue([{ id: 'a1' }]);
    db.transactionCache.findMany.mockResolvedValue([{ id: 'c1', description: 'PADARIA' }]);

    const data = await service.export('user-1');

    expect(data.aiInsights).toEqual([{ id: 'a1' }]);
    expect(data.transactionCache).toEqual([{ id: 'c1', description: 'PADARIA' }]);
    for (const table of TABLES) expect(db[table].findMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });

  it('elimina tudo do usuário e devolve as contagens; repetir não falha', async () => {
    db.aiInsight.deleteMany.mockResolvedValue({ count: 4 });
    db.transactionCache.deleteMany.mockResolvedValue({ count: 120 });

    expect(await service.purge('user-1')).toEqual({ aiInsights: 4, financialInsights: 0, transactionCache: 120, companyIntelligence: 0 });
    for (const table of TABLES) expect(db[table].deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });

    db.aiInsight.deleteMany.mockResolvedValue({ count: 0 });
    db.transactionCache.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.purge('user-1')).resolves.toMatchObject({ aiInsights: 0, transactionCache: 0 });
  });
});
