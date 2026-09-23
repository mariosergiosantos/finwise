jest.mock('./prisma', () => ({
  prisma: { account: { count: jest.fn() } },
}));

import { prisma } from './prisma';
import { assertAccountsOwnedBy } from './account-ownership';

const count = prisma.account.count as jest.Mock;

describe('assertAccountsOwnedBy', () => {
  beforeEach(() => jest.resetAllMocks());

  it('nao consulta o banco quando nenhuma conta foi informada', async () => {
    await expect(assertAccountsOwnedBy('user-1', [null, undefined])).resolves.toBeUndefined();
    expect(count).not.toHaveBeenCalled();
  });

  it('aceita contas do proprio usuario, ignorando repeticoes', async () => {
    count.mockResolvedValue(1);

    await expect(assertAccountsOwnedBy('user-1', ['a1', 'a1', null])).resolves.toBeUndefined();
    expect(count).toHaveBeenCalledWith({ where: { userId: 'user-1', id: { in: ['a1'] } } });
  });

  it('recusa com 400 quando alguma conta pertence a outro usuario', async () => {
    count.mockResolvedValue(1);

    await expect(assertAccountsOwnedBy('user-1', ['a1', 'conta-do-parceiro'])).rejects.toMatchObject({ statusCode: 400 });
  });
});
