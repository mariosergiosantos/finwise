jest.mock('../../lib/prisma', () => {
  const model = () => ({ findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 0 }) });
  return {
    prisma: {
      aiInsight: model(), financialInsight: model(), transactionCache: model(), companyIntelligence: model(),
      chatConversation: model(), chatMessage: model(),
      $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
    },
  };
});

import { prisma } from '../../lib/prisma';
import { UserDataService } from './user-data.service';

const service = new UserDataService();
const db = prisma as unknown as Record<string, { findMany: jest.Mock; deleteMany: jest.Mock }>;
const TABLES = ['aiInsight', 'financialInsight', 'transactionCache', 'companyIntelligence', 'chatConversation'];
const PURGE_TABLES = [...TABLES, 'chatMessage'];

describe('UserDataService', () => {
  it('exporta o que o serviço guarda do usuário, e só dele', async () => {
    db.aiInsight.findMany.mockResolvedValue([{ id: 'a1' }]);
    db.transactionCache.findMany.mockResolvedValue([{ id: 'c1', description: 'PADARIA' }]);

    const data = await service.export('user-1');

    expect(data.aiInsights).toEqual([{ id: 'a1' }]);
    expect(data.transactionCache).toEqual([{ id: 'c1', description: 'PADARIA' }]);
    for (const table of TABLES.filter((name) => name !== 'chatConversation')) expect(db[table].findMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    // O histórico do chat sai com as mensagens aninhadas, só do usuário.
    expect(db.chatConversation.findMany).toHaveBeenCalledWith({ where: { userId: 'user-1' }, include: { messages: { orderBy: { createdAt: 'asc' } } } });
    expect(data.chatConversations).toEqual([]);
  });

  it('elimina tudo do usuário e devolve as contagens; repetir não falha', async () => {
    db.aiInsight.deleteMany.mockResolvedValue({ count: 4 });
    db.transactionCache.deleteMany.mockResolvedValue({ count: 120 });

    db.chatMessage.deleteMany.mockResolvedValue({ count: 8 });
    db.chatConversation.deleteMany.mockResolvedValue({ count: 2 });

    expect(await service.purge('user-1')).toEqual({
      aiInsights: 4, financialInsights: 0, transactionCache: 120, companyIntelligence: 0, chatMessages: 8, chatConversations: 2,
    });
    for (const table of PURGE_TABLES) expect(db[table].deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });

    db.aiInsight.deleteMany.mockResolvedValue({ count: 0 });
    db.transactionCache.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.purge('user-1')).resolves.toMatchObject({ aiInsights: 0, transactionCache: 0 });
  });
});
