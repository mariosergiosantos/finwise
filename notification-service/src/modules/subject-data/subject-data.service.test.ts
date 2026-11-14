jest.mock('../../lib/prisma', () => ({
  prisma: { notification: { findMany: jest.fn(), deleteMany: jest.fn() } },
}));

import { prisma } from '../../lib/prisma';
import { SubjectDataService } from './subject-data.service';

const service = new SubjectDataService();
const db = prisma.notification as unknown as { findMany: jest.Mock; deleteMany: jest.Mock };

beforeEach(() => jest.clearAllMocks());

describe('SubjectDataService', () => {
  it('exporta as notificações enviadas aos destinatários informados, com as tentativas de entrega', async () => {
    db.findMany.mockResolvedValue([{ id: 'n1', recipient: 'a@b.com', deliveryAttempts: [{ id: 'd1' }] }]);

    const data = await service.export(['a@b.com', '+5511999999999']);

    expect(data.notifications).toHaveLength(1);
    expect(db.findMany).toHaveBeenCalledWith({
      where: { recipient: { in: ['a@b.com', '+5511999999999'] } },
      orderBy: { createdAt: 'asc' },
      include: { deliveryAttempts: true },
    });
  });

  it('elimina só as dos destinatários informados e devolve a contagem; repetir não falha', async () => {
    db.deleteMany.mockResolvedValueOnce({ count: 7 }).mockResolvedValueOnce({ count: 0 });

    expect(await service.purge(['a@b.com'])).toEqual({ notifications: 7 });
    expect(db.deleteMany).toHaveBeenCalledWith({ where: { recipient: { in: ['a@b.com'] } } });
    expect(await service.purge(['a@b.com'])).toEqual({ notifications: 0 });
  });
});
