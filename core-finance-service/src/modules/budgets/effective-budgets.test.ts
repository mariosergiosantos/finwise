jest.mock('../../lib/prisma', () => ({
  prisma: {
    budget: { findMany: jest.fn(), findFirst: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { selfScope, type DataScope } from '../../lib/data-scope';
import { findEffectiveBudget, findEffectiveBudgets, pickEffectiveBudgets, versionsUpTo } from './effective-budgets';

const cat = (id: string, name: string) => ({ id, name });

function version(overrides: Record<string, unknown>) {
  return {
    userId: 'me',
    categoryId: 'c-mercado',
    month: 9,
    year: 2026,
    active: true,
    sharedWithFamily: false,
    monthlyLimit: 500,
    category: cat('c-mercado', 'Mercado'),
    ...overrides,
  } as any;
}

const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };
const member: DataScope = { requesterId: 'me', mode: 'member', sharedOwnerIds: ['partner'], includeOwn: false };

describe('versionsUpTo', () => {
  it('pega o mesmo mês e tudo antes, inclusive anos anteriores', () => {
    expect(versionsUpTo(11, 2026)).toEqual({ OR: [{ year: { lt: 2026 } }, { year: 2026, month: { lte: 11 } }] });
  });
});

describe('pickEffectiveBudgets', () => {
  it('fica com a versão mais nova de cada categoria (a lista chega da mais nova para a mais antiga)', () => {
    const rows = [
      version({ month: 11, monthlyLimit: 700 }),
      version({ month: 10, monthlyLimit: 600 }),
      version({ month: 9, monthlyLimit: 500 }),
    ];

    const result = pickEffectiveBudgets(rows, selfScope('me'));

    expect(result).toHaveLength(1);
    expect(result[0].monthlyLimit).toBe(700);
  });

  it('versão inativa (excluído a partir daquele mês) faz a categoria sumir, sem ressuscitar a antiga', () => {
    const rows = [version({ month: 11, active: false }), version({ month: 9 })];

    expect(pickEffectiveBudgets(rows, selfScope('me'))).toEqual([]);
  });

  it('categorias diferentes convivem e saem em ordem alfabética (pt-BR)', () => {
    const rows = [
      version({ categoryId: 'c-z', category: cat('c-z', 'Transporte') }),
      version({ categoryId: 'c-a', category: cat('c-a', 'Álcool e bar') }),
      version({ categoryId: 'c-m', category: cat('c-m', 'Mercado') }),
    ];

    expect(pickEffectiveBudgets(rows, selfScope('me')).map((b) => b.category.name)).toEqual([
      'Álcool e bar',
      'Mercado',
      'Transporte',
    ]);
  });

  it('na visão familiar, mostra os próprios e só os compartilhados dos outros membros', () => {
    const rows = [
      version({ userId: 'me', categoryId: 'c1', category: cat('c1', 'Mercado') }),
      version({ userId: 'partner', categoryId: 'c2', category: cat('c2', 'Lazer'), sharedWithFamily: true }),
      version({ userId: 'partner', categoryId: 'c3', category: cat('c3', 'Saúde'), sharedWithFamily: false }),
    ];

    expect(pickEffectiveBudgets(rows, family).map((b) => b.category.name)).toEqual(['Lazer', 'Mercado']);
  });

  it('se o dono deixou de compartilhar na versão nova, a versão antiga compartilhada não reaparece', () => {
    const rows = [
      version({ userId: 'partner', month: 11, sharedWithFamily: false }),
      version({ userId: 'partner', month: 9, sharedWithFamily: true }),
    ];

    expect(pickEffectiveBudgets(rows, family)).toEqual([]);
  });

  it('na visão de um membro, não inclui os próprios', () => {
    const rows = [
      version({ userId: 'me', categoryId: 'c1', category: cat('c1', 'Mercado') }),
      version({ userId: 'partner', categoryId: 'c2', category: cat('c2', 'Lazer'), sharedWithFamily: true }),
    ];

    expect(pickEffectiveBudgets(rows, member).map((b) => b.category.name)).toEqual(['Lazer']);
  });

  it('o mesmo nome de categoria de usuários diferentes não se mistura', () => {
    const rows = [
      version({ userId: 'me', categoryId: 'c-me', monthlyLimit: 300 }),
      version({ userId: 'partner', categoryId: 'c-partner', monthlyLimit: 200, sharedWithFamily: true }),
    ];

    expect(pickEffectiveBudgets(rows, family)).toHaveLength(2);
  });

  it('tolera categoria ausente na ordenação', () => {
    const rows = [version({ categoryId: 'c1', category: null }), version({ categoryId: 'c2', category: cat('c2', 'Mercado') })];

    expect(pickEffectiveBudgets(rows, selfScope('me'))).toHaveLength(2);
  });
});

describe('findEffectiveBudgets', () => {
  beforeEach(() => jest.resetAllMocks());

  it('consulta as versões do mês para trás, da mais nova para a mais antiga, e resolve', async () => {
    (prisma.budget.findMany as jest.Mock).mockResolvedValue([
      version({ month: 11, monthlyLimit: 700 }),
      version({ month: 9, monthlyLimit: 500 }),
    ]);

    const result = await findEffectiveBudgets(selfScope('me'), 11, 2026);

    expect(prisma.budget.findMany).toHaveBeenCalledWith({
      where: { userId: { in: ['me'] }, OR: [{ year: { lt: 2026 } }, { year: 2026, month: { lte: 11 } }] },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      include: { category: { select: { id: true, name: true } } },
    });
    expect(result.map((b) => b.monthlyLimit)).toEqual([700]);
  });

  it('na visão familiar consulta os usuários do grupo (a visibilidade é aplicada depois de escolher a versão)', async () => {
    (prisma.budget.findMany as jest.Mock).mockResolvedValue([]);

    await findEffectiveBudgets(family, 11, 2026);

    expect((prisma.budget.findMany as jest.Mock).mock.calls[0][0].where.userId).toEqual({ in: ['me', 'partner'] });
  });
});

describe('findEffectiveBudget', () => {
  beforeEach(() => jest.resetAllMocks());

  it('devolve a versão vigente da categoria', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(version({ month: 9 }));

    const result = await findEffectiveBudget('me', 'c-mercado', 11, 2026);

    expect(result).toMatchObject({ month: 9, monthlyLimit: 500 });
    expect(prisma.budget.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'me', categoryId: 'c-mercado', OR: [{ year: { lt: 2026 } }, { year: 2026, month: { lte: 11 } }] },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    }));
  });

  it('devolve null quando não há versão ou ela foi excluída', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValueOnce(null);
    expect(await findEffectiveBudget('me', 'c-mercado', 11, 2026)).toBeNull();

    (prisma.budget.findFirst as jest.Mock).mockResolvedValueOnce(version({ active: false }));
    expect(await findEffectiveBudget('me', 'c-mercado', 11, 2026)).toBeNull();
  });
});
