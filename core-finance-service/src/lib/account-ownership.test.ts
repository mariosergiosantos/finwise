jest.mock('./prisma', () => ({
  prisma: { account: { count: jest.fn(), findMany: jest.fn() }, institution: { count: jest.fn() } },
}));

import { prisma } from './prisma';
import {
  assertAccountsAcceptManualEntries,
  assertAccountsOwnedBy,
  assertInstitutionOwnedBy,
  CONNECTED_ACCOUNT_MANUAL_ENTRY_MESSAGE,
} from './account-ownership';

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

describe('assertInstitutionOwnedBy', () => {
  const institutionCount = prisma.institution.count as jest.Mock;

  beforeEach(() => jest.resetAllMocks());

  it('nao consulta o banco sem instituicao', async () => {
    await expect(assertInstitutionOwnedBy('user-1', null)).resolves.toBeUndefined();
    await expect(assertInstitutionOwnedBy('user-1', undefined)).resolves.toBeUndefined();
    expect(institutionCount).not.toHaveBeenCalled();
  });

  it('aceita instituicao do proprio usuario', async () => {
    institutionCount.mockResolvedValue(1);

    await expect(assertInstitutionOwnedBy('user-1', 'i1')).resolves.toBeUndefined();
    expect(institutionCount).toHaveBeenCalledWith({ where: { userId: 'user-1', id: 'i1' } });
  });

  it('recusa com 400 quando a instituicao e de outro usuario', async () => {
    institutionCount.mockResolvedValue(0);

    await expect(assertInstitutionOwnedBy('user-1', 'i-alheia')).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('assertAccountsAcceptManualEntries', () => {
  const findMany = prisma.account.findMany as jest.Mock;

  beforeEach(() => jest.resetAllMocks());

  it('nao consulta o banco sem conta (lancamento sem conta e permitido)', async () => {
    await expect(assertAccountsAcceptManualEntries('user-1', [null, undefined])).resolves.toBeUndefined();
    expect(findMany).not.toHaveBeenCalled();
  });

  it('aceita contas manuais, consultando so as do usuario e sem repeticoes', async () => {
    findMany.mockResolvedValue([]);

    await expect(assertAccountsAcceptManualEntries('user-1', ['a1', 'a1', null])).resolves.toBeUndefined();
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', id: { in: ['a1'] }, source: 'open_finance' },
      select: { id: true },
    });
  });

  it('recusa com 409 e a mensagem em portugues quando alguma conta e conectada ao banco', async () => {
    findMany.mockResolvedValue([{ id: 'a2' }]);

    await expect(assertAccountsAcceptManualEntries('user-1', ['a1', 'a2'])).rejects.toMatchObject({
      statusCode: 409,
      message: CONNECTED_ACCOUNT_MANUAL_ENTRY_MESSAGE,
      errorCode: 'CONNECTED_ACCOUNT_MANUAL_ENTRY',
    });
  });
});
