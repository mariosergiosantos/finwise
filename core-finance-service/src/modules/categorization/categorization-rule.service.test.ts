jest.mock('../../lib/prisma', () => ({
  prisma: {
    categorizationRule: { findMany: jest.fn(), upsert: jest.fn(), updateMany: jest.fn() },
    transaction: { count: jest.fn(), updateMany: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { CategorizationRuleService, ruleKey } from './categorization-rule.service';

const service = new CategorizationRuleService();
const db = prisma as unknown as {
  categorizationRule: { findMany: jest.Mock; upsert: jest.Mock; updateMany: jest.Mock };
  transaction: { count: jest.Mock; updateMany: jest.Mock };
};

beforeEach(() => jest.resetAllMocks());

describe('resolveMany', () => {
  it('uma consulta escopada por usuário, indexada por tipo e chave', async () => {
    db.categorizationRule.findMany.mockResolvedValue([{ id: 'r1', merchantKey: 'padaria', type: 'expense' }]);

    const result = await service.resolveMany('u1', [
      { merchantKey: 'padaria', type: 'expense' },
      { merchantKey: 'padaria', type: 'income' },
      { merchantKey: '', type: 'expense' },
    ]);

    expect(db.categorizationRule.findMany).toHaveBeenCalledWith({ where: { userId: 'u1', merchantKey: { in: ['padaria'] } } });
    expect(result.get(ruleKey('expense', 'padaria'))).toMatchObject({ id: 'r1' });
    expect(result.has(ruleKey('income', 'padaria'))).toBe(false);
  });

  it('sem chaves não consulta o banco', async () => {
    expect((await service.resolveMany('u1', [{ merchantKey: '', type: 'expense' }])).size).toBe(0);
    expect(db.categorizationRule.findMany).not.toHaveBeenCalled();
  });
});

describe('upsert', () => {
  it('cria ou atualiza pela chave única (usuário, chave, tipo)', async () => {
    const rule = { merchantKey: 'padaria', type: 'expense' as const, categoryId: 'c', subCategoryId: 's' };
    await service.upsert('u1', rule);

    expect(db.categorizationRule.upsert).toHaveBeenCalledWith({
      where: { userId_merchantKey_type: { userId: 'u1', merchantKey: 'padaria', type: 'expense' } },
      create: { userId: 'u1', ...rule },
      update: { categoryId: 'c', subCategoryId: 's' },
    });
  });
});

describe('touch', () => {
  it('incrementa o uso das regras aplicadas', async () => {
    await service.touch(['r1', 'r2']);
    expect(db.categorizationRule.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['r1', 'r2'] } },
      data: { hits: { increment: 1 }, lastAppliedAt: expect.any(Date) },
    });
  });

  it('lista vazia não toca no banco', async () => {
    await service.touch([]);
    expect(db.categorizationRule.updateMany).not.toHaveBeenCalled();
  });
});

describe('semelhantes', () => {
  const target = { categoryId: 'c', subCategoryId: 's' };

  it('só conta transações do usuário, mesma chave e tipo, que mudariam e que ele não definiu', async () => {
    db.transaction.count.mockResolvedValue(3);

    expect(await service.countSimilar('u1', 'padaria', 'expense', 't1', target)).toBe(3);

    const where = db.transaction.count.mock.calls[0][0].where;
    expect(where).toMatchObject({ userId: 'u1', merchantKey: 'padaria', type: 'expense', id: { not: 't1' } });
    expect(where.OR).toEqual([
      { categoryId: null }, { categoryId: { not: 'c' } }, { subCategoryId: null }, { subCategoryId: { not: 's' } },
    ]);
    // Protege o que o usuario definiu: origem user, trava de categoria e manuais anteriores a feature.
    expect(where.AND).toEqual([
      { categoryLockedAt: null },
      { OR: [{ categorySource: { in: ['ai', 'rule', 'provider'] } }, { categorySource: null, source: 'open_finance' }] },
    ]);
  });

  it('sem subcategoria alvo não compara subcategoria', async () => {
    db.transaction.count.mockResolvedValue(0);
    await service.countSimilar('u1', 'padaria', 'expense', 't1', { categoryId: 'c', subCategoryId: null });
    expect(db.transaction.count.mock.calls[0][0].where.OR).toEqual([{ categoryId: null }, { categoryId: { not: 'c' } }]);
  });

  it('aplica como regra (origem rule, confiança 1) com o mesmo filtro', async () => {
    db.transaction.updateMany.mockResolvedValue({ count: 4 });

    expect(await service.applyToSimilar('u1', 'padaria', 'expense', 't1', target)).toBe(4);

    const arg = db.transaction.updateMany.mock.calls[0][0];
    expect(arg.data).toEqual({ categoryId: 'c', subCategoryId: 's', categorySource: 'rule', categoryConfidence: 1 });
    expect(arg.where).toMatchObject({ userId: 'u1', merchantKey: 'padaria', id: { not: 't1' } });
  });
});
