jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    transaction: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: {
    getFeatureLimit: jest.fn(),
  },
}));

jest.mock('../../lib/account-ownership', () => ({
  assertInstitutionOwnedBy: jest.fn().mockResolvedValue(undefined),
}));

import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';

const INSTITUTION_ID = '33333333-3333-4333-8333-333333333333';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { assertInstitutionOwnedBy } from '../../lib/account-ownership';
import { createAccountSchema, updateAccountSchema } from './account.schema';
import { AccountService } from './account.service';

const service = new AccountService();

const getFeatureLimit = billingFeatureGateClient.getFeatureLimit as jest.Mock;

describe('AccountService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('list', () => {
    it('escopa por userId, ignora contas arquivadas por padrao e converte initialBalance para number', async () => {
      (prisma.account.findMany as jest.Mock).mockResolvedValue([
        { id: 'a1', userId: 'user-1', name: 'Nubank', type: 'checking', institutionName: null, color: null, initialBalance: '100.50', archivedAt: null, createdAt: new Date(), updatedAt: new Date() },
      ]);

      const result = await service.list('user-1', false);

      expect(prisma.account.findMany).toHaveBeenCalledWith({
        include: expect.any(Object),
        where: { userId: 'user-1', archivedAt: null },
        orderBy: { name: 'asc' },
      });
      expect(result[0].initialBalance).toBe(100.5);
      expect(typeof result[0].initialBalance).toBe('number');
    });

    it('nao expoe holderName (nome civil do titular) nem externalId', async () => {
      (prisma.account.findMany as jest.Mock).mockResolvedValue([
        { id: 'a1', userId: 'user-1', name: 'Nubank', type: 'checking', institutionName: null, color: null, initialBalance: '1', externalId: 'ext-1', holderName: 'Maria da Silva', archivedAt: null, createdAt: new Date(), updatedAt: new Date() },
      ]);

      const result = await service.list('user-1', false);

      expect(result[0]).not.toHaveProperty('holderName');
      expect(result[0]).not.toHaveProperty('externalId');
    });

    it('inclui contas arquivadas quando includeArchived=true', async () => {
      (prisma.account.findMany as jest.Mock).mockResolvedValue([]);

      await service.list('user-1', true);

      expect(prisma.account.findMany).toHaveBeenCalledWith({
        include: expect.any(Object),
        where: { userId: 'user-1' },
        orderBy: { name: 'asc' },
      });
    });
  });

  describe('create', () => {
    it('cria conta quando limite nao definido (undefined/null)', async () => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.account.create as jest.Mock).mockResolvedValue({
        id: 'a1', userId: 'user-1', name: 'Nubank', type: 'checking', institutionName: null, color: null, initialBalance: '0', archivedAt: null, createdAt: new Date(), updatedAt: new Date(),
      });

      const result = await service.create('user-1', { name: 'Nubank', institutionId: INSTITUTION_ID });

      expect(prisma.account.count).not.toHaveBeenCalled();
      expect(result).toMatchObject({ name: 'Nubank' });
    });

    it('a conta nasce zerada, na instituição informada, mesmo que venha um saldo', async () => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.account.create as jest.Mock).mockResolvedValue({
        id: 'a1', userId: 'user-1', name: 'Nubank', type: 'checking', institutionName: null, color: null, initialBalance: '0', archivedAt: null, createdAt: new Date(), updatedAt: new Date(),
      });

      await service.create('user-1', { name: 'Nubank', institutionId: INSTITUTION_ID, initialBalance: 999 } as never);

      expect(assertInstitutionOwnedBy).toHaveBeenCalledWith('user-1', INSTITUTION_ID);
      expect(prisma.account.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ institutionId: INSTITUTION_ID, initialBalance: 0 }),
      }));
    });

    it('retorna limitReached quando contagem atinge o limite do plano', async () => {
      getFeatureLimit.mockResolvedValue(2);
      (prisma.account.count as jest.Mock).mockResolvedValue(2);

      const result = await service.create('user-1', { name: 'Nubank', institutionId: INSTITUTION_ID });

      expect(result).toEqual({
        limitReached: true,
        current: 2,
        limit: 2,
        featureKey: expect.any(String),
      });
      expect(prisma.account.create).not.toHaveBeenCalled();
    });

    it('cria conta quando contagem abaixo do limite', async () => {
      getFeatureLimit.mockResolvedValue(5);
      (prisma.account.count as jest.Mock).mockResolvedValue(1);
      (prisma.account.create as jest.Mock).mockResolvedValue({
        id: 'a2', userId: 'user-1', name: 'Itau', type: 'checking', institutionName: null, color: null, initialBalance: '0', archivedAt: null, createdAt: new Date(), updatedAt: new Date(),
      });

      const result = await service.create('user-1', { name: 'Itau', institutionId: INSTITUTION_ID });

      expect(prisma.account.create).toHaveBeenCalled();
      expect(result).toMatchObject({ name: 'Itau' });
    });
  });

  describe('schemas', () => {
    it('a instituição é obrigatória na criação e não aceita saldo inicial', () => {
      expect(createAccountSchema.safeParse({ name: 'Nubank' }).success).toBe(false);
      expect(createAccountSchema.safeParse({ name: 'Nubank', institutionId: null }).success).toBe(false);
      expect(createAccountSchema.safeParse({ name: 'Nubank', institutionId: 'nao-e-uuid' }).success).toBe(false);

      const parsed = createAccountSchema.parse({ name: 'Nubank', institutionId: INSTITUTION_ID, initialBalance: 150 });
      expect(parsed).not.toHaveProperty('initialBalance');
      expect(parsed).toMatchObject({ institutionId: INSTITUTION_ID, type: 'other', sharedWithFamily: false });
    });

    it('na edição a instituição pode trocar, mas não ser removida, e o saldo antigo segue ajustável', () => {
      expect(updateAccountSchema.safeParse({ name: 'Novo' }).success).toBe(true);
      expect(updateAccountSchema.safeParse({ institutionId: INSTITUTION_ID }).success).toBe(true);
      expect(updateAccountSchema.safeParse({ institutionId: null }).success).toBe(false);
      expect(updateAccountSchema.safeParse({ initialBalance: 10 }).success).toBe(true);
    });
  });

  describe('update', () => {
    it('atualiza conta com sucesso', async () => {
      (prisma.account.update as jest.Mock).mockResolvedValue({
        id: 'a1', userId: 'user-1', name: 'Novo nome', type: 'checking', institutionName: null, color: null, initialBalance: '0', archivedAt: null, createdAt: new Date(), updatedAt: new Date(),
      });

      const result = await service.update('user-1', 'a1', { name: 'Novo nome' });

      expect(prisma.account.update).toHaveBeenCalledWith({
        include: expect.any(Object),
        where: { id: 'a1', userId: 'user-1' },
        data: { name: 'Novo nome' },
      });
      expect(result).toMatchObject({ name: 'Novo nome' });
    });

    it('a resposta da edicao nao expoe holderName', async () => {
      (prisma.account.update as jest.Mock).mockResolvedValue({
        id: 'a1', userId: 'user-1', name: 'Novo nome', type: 'checking', institutionName: null, color: null, initialBalance: '0', holderName: 'Maria da Silva', archivedAt: null, createdAt: new Date(), updatedAt: new Date(),
      });

      const result = await service.update('user-1', 'a1', { name: 'Novo nome' });

      expect(result).not.toHaveProperty('holderName');
    });

    it('retorna notFound quando Prisma lanca P2025', async () => {
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.account.update as jest.Mock).mockRejectedValue(err);

      const result = await service.update('user-1', 'a1', { name: 'X' });

      expect(result).toEqual({ notFound: true });
    });

    it('relanca outros erros', async () => {
      (prisma.account.update as jest.Mock).mockRejectedValue(new Error('db down'));
      await expect(service.update('user-1', 'a1', { name: 'X' })).rejects.toThrow('db down');
    });
  });

  describe('archive/unarchive', () => {
    it('arquiva conta setando archivedAt', async () => {
      (prisma.account.update as jest.Mock).mockResolvedValue({
        id: 'a1', userId: 'user-1', name: 'Nubank', type: 'checking', institutionName: null, color: null, initialBalance: '0', archivedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
      });

      await service.archive('user-1', 'a1');

      expect(prisma.account.update).toHaveBeenCalledWith({
        include: expect.any(Object),
        where: { id: 'a1', userId: 'user-1' },
        data: { archivedAt: expect.any(Date) },
      });
    });

    const archived = { id: 'a1', userId: 'user-1', archivedAt: new Date('2026-10-01') };

    it('reativa conta limpando archivedAt', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue(archived);
      getFeatureLimit.mockResolvedValue(null);
      (prisma.account.update as jest.Mock).mockResolvedValue({
        id: 'a1', userId: 'user-1', name: 'Nubank', type: 'checking', institutionName: null, color: null, initialBalance: '0', archivedAt: null, createdAt: new Date(), updatedAt: new Date(),
      });

      await service.unarchive('user-1', 'a1');

      expect(prisma.account.update).toHaveBeenCalledWith({
        include: expect.any(Object),
        where: { id: 'a1', userId: 'user-1' },
        data: { archivedAt: null },
      });
    });

    it('archive retorna notFound quando Prisma lanca P2025', async () => {
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.account.update as jest.Mock).mockRejectedValue(err);
      expect(await service.archive('user-1', 'a1')).toEqual({ notFound: true });
    });

    it('archive relanca outros erros', async () => {
      (prisma.account.update as jest.Mock).mockRejectedValue(new Error('db down'));
      await expect(service.archive('user-1', 'a1')).rejects.toThrow('db down');
    });

    it('unarchive retorna notFound quando a conta nao e do usuario', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue(null);

      expect(await service.unarchive('user-1', 'a1')).toEqual({ notFound: true });
      expect(prisma.account.findUnique).toHaveBeenCalledWith({
        where: { id: 'a1', userId: 'user-1' },
        select: { archivedAt: true },
      });
      expect(prisma.account.update).not.toHaveBeenCalled();
    });

    it('unarchive retorna notFound quando Prisma lanca P2025', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue(archived);
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.account.update as jest.Mock).mockRejectedValue(err);
      expect(await service.unarchive('user-1', 'a1')).toEqual({ notFound: true });
    });

    it('unarchive relanca outros erros', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue(archived);
      (prisma.account.update as jest.Mock).mockRejectedValue(new Error('db down'));
      await expect(service.unarchive('user-1', 'a1')).rejects.toThrow('db down');
    });

    it('unarchive confere o limite de contas ativas do plano (BIL-05)', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue(archived);
      getFeatureLimit.mockResolvedValue(2);
      (prisma.account.count as jest.Mock).mockResolvedValue(2);

      const result = await service.unarchive('user-1', 'a1');

      expect(result).toEqual({ limitReached: true, current: 2, limit: 2, featureKey: 'accounts_active' });
      expect(getFeatureLimit).toHaveBeenCalledWith('user-1', 'accounts_active');
      expect(prisma.account.update).not.toHaveBeenCalled();
    });

    it('unarchive de conta que ja esta ativa nao consome o limite', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue({ ...archived, archivedAt: null });
      (prisma.account.update as jest.Mock).mockResolvedValue({
        id: 'a1', userId: 'user-1', name: 'Nubank', type: 'checking', institutionName: null, color: null, initialBalance: '0', archivedAt: null, createdAt: new Date(), updatedAt: new Date(),
      });

      await service.unarchive('user-1', 'a1');

      expect(getFeatureLimit).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('retorna notFound quando conta nao existe', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.delete('user-1', 'a1');

      expect(result).toEqual({ notFound: true });
      expect(prisma.transaction.count).not.toHaveBeenCalled();
    });

    it('retorna conflict quando ha transacoes vinculadas', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue({ id: 'a1' });
      (prisma.transaction.count as jest.Mock).mockResolvedValue(3);

      const result = await service.delete('user-1', 'a1');

      expect(result).toEqual({ conflict: true });
      expect(prisma.account.delete).not.toHaveBeenCalled();
    });

    it('exclui conta sem transacoes vinculadas', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue({ id: 'a1' });
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      (prisma.account.delete as jest.Mock).mockResolvedValue({});

      const result = await service.delete('user-1', 'a1');

      expect(prisma.account.delete).toHaveBeenCalledWith({ where: { id: 'a1', userId: 'user-1' } });
      expect(result).toEqual({ ok: true });
    });

    it('retorna notFound quando Prisma lanca P2025 na exclusao (corrida)', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue({ id: 'a1' });
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.account.delete as jest.Mock).mockRejectedValue(err);

      const result = await service.delete('user-1', 'a1');

      expect(result).toEqual({ notFound: true });
    });

    it('relanca outros erros na exclusao', async () => {
      (prisma.account.findUnique as jest.Mock).mockResolvedValue({ id: 'a1' });
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      (prisma.account.delete as jest.Mock).mockRejectedValue(new Error('db down'));

      await expect(service.delete('user-1', 'a1')).rejects.toThrow('db down');
    });
  });

  describe('getSummary', () => {
    it('calcula saldo por conta somando initialBalance e transacoes confirmadas', async () => {
      (prisma.account.findMany as jest.Mock).mockResolvedValue([
        { id: 'a1', userId: 'user-1', name: 'Nubank', type: 'checking', institutionName: null, color: null, initialBalance: '100', archivedAt: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 'a2', userId: 'user-1', name: 'Itau', type: 'checking', institutionName: null, color: null, initialBalance: '0', archivedAt: null, createdAt: new Date(), updatedAt: new Date() },
      ]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        { accountId: 'a1', type: 'income', amount: '500' },
        { accountId: 'a1', type: 'expense', amount: '150' },
        { accountId: 'a2', type: 'income', amount: '200' },
      ]);

      const result = await service.getSummary('user-1');

      expect(result.accounts.find((a) => a.id === 'a1')?.balance).toBe(450);
      expect(result.accounts.find((a) => a.id === 'a2')?.balance).toBe(200);
      expect(result.totalBalance).toBe(650);
      expect(prisma.transaction.findMany).toHaveBeenCalledWith({
        where: { userId: { in: ['user-1'] }, status: 'confirmed', accountId: { in: ['a1', 'a2'] } },
        select: { accountId: true, type: true, amount: true },
      });
    });

    it('o resumo nao expoe holderName das contas', async () => {
      (prisma.account.findMany as jest.Mock).mockResolvedValue([
        { id: 'a1', userId: 'user-1', name: 'Nubank', type: 'checking', institutionName: null, color: null, initialBalance: '100', holderName: 'Maria da Silva', archivedAt: null, createdAt: new Date(), updatedAt: new Date() },
      ]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.getSummary('user-1');

      expect(result.accounts[0]).not.toHaveProperty('holderName');
    });

    it('retorna saldo zerado quando nao ha contas', async () => {
      (prisma.account.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.getSummary('user-1');

      expect(result).toEqual({ totalBalance: 0, creditCardDebt: 0, creditCards: [], accounts: [] });
    });
  });
});
