jest.mock('./prisma', () => ({
  prisma: { category: { count: jest.fn() } },
}));

import { prisma } from './prisma';
import { assertCategoryOwnedBy } from './category-ownership';

const count = prisma.category.count as jest.Mock;

describe('assertCategoryOwnedBy', () => {
  beforeEach(() => jest.resetAllMocks());

  it('nao consulta o banco quando nenhuma categoria foi informada', async () => {
    await expect(assertCategoryOwnedBy('user-1', [null, undefined])).resolves.toBeUndefined();
    expect(count).not.toHaveBeenCalled();
  });

  it('aceita categorias do sistema ou do proprio usuario, ignorando repeticoes', async () => {
    count.mockResolvedValue(1);

    await expect(assertCategoryOwnedBy('user-1', ['c1', 'c1', null])).resolves.toBeUndefined();
    expect(count).toHaveBeenCalledWith({
      where: { id: { in: ['c1'] }, OR: [{ isSystem: true }, { userId: 'user-1' }] },
    });
  });

  it('recusa com 400 quando alguma categoria pertence a outro usuario', async () => {
    count.mockResolvedValue(1);

    await expect(assertCategoryOwnedBy('user-1', ['c1', 'categoria-do-parceiro'])).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
