jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: { findMany: jest.fn() },
    budget: { findMany: jest.fn() },
    category: { findMany: jest.fn() },
    goal: { findMany: jest.fn() },
    account: { findMany: jest.fn() },
  },
}));

jest.mock('../../lib/logger.decorator', () => ({
  Logged: () => (target: unknown) => target,
}));

import { prisma } from '../../lib/prisma';
import { AnalyticsService } from './analytics.service';

const findMany = prisma.transaction.findMany as jest.Mock;

describe('AnalyticsService exclui movimentos entre contas proprias', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    findMany.mockResolvedValue([]);
    (prisma.budget.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.category.findMany as jest.Mock).mockResolvedValue([]);
  });

  it('em toda consulta que soma transacoes', async () => {
    const service = new AnalyticsService() as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    const methods = Object.getOwnPropertyNames(AnalyticsService.prototype).filter((name) => name !== 'constructor');
    const called = new Set<string>();

    for (const method of methods) {
      findMany.mockClear();
      await Promise.resolve()
        .then(() => service[method]('11111111-1111-4111-8111-111111111111', 11, 2026))
        .catch(() => undefined);

      for (const [args] of findMany.mock.calls) {
        called.add(method);
        expect({ method, where: args.where }).toMatchObject({ where: { excludedFromTotals: false } });
      }
    }

    expect(called.size).toBeGreaterThanOrEqual(3);
  });
});
