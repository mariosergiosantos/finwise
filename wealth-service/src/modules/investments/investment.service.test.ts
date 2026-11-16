jest.mock('../../lib/prisma', () => ({
  prisma: {
    investment: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}));

import { prisma } from '../../lib/prisma';
import { listInvestmentsSchema } from './investment.schema';
import { InvestmentService } from './investment.service';

const prismaMock = prisma as any;
const service = new InvestmentService();

describe('InvestmentService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('list: filtros', () => {
    const base = { page: 1, limit: 10, includeRedeemed: false };

    beforeEach(() => {
      prismaMock.investment.findMany.mockResolvedValue([]);
      prismaMock.investment.count.mockResolvedValue(0);
    });

    const lastWhere = () => prismaMock.investment.findMany.mock.calls[0][0].where;

    it('oculta resgatados por padrao', async () => {
      await service.list('user-1', base);

      expect(lastWhere()).toEqual({ userId: 'user-1', status: { not: 'redeemed' } });
    });

    it('inclui resgatados quando includeRedeemed=true', async () => {
      await service.list('user-1', { ...base, includeRedeemed: true });

      expect(lastWhere()).toEqual({ userId: 'user-1' });
    });

    it('status explicito vence includeRedeemed (permite listar so resgatados)', async () => {
      await service.list('user-1', { ...base, status: 'redeemed' });

      expect(lastWhere()).toEqual({ userId: 'user-1', status: 'redeemed' });
    });

    it('filtra por nome e instituicao sem diferenciar maiusculas', async () => {
      await service.list('user-1', { ...base, search: 'tesouro', institution: 'xp' });

      expect(lastWhere()).toEqual({
        userId: 'user-1',
        status: { not: 'redeemed' },
        name: { contains: 'tesouro', mode: 'insensitive' },
        institution: { contains: 'xp', mode: 'insensitive' },
      });
    });

    it('combina tipo de alocacao com os demais filtros', async () => {
      await service.list('user-1', { ...base, type: 'crypto', includeRedeemed: true });

      expect(lastWhere()).toEqual({ userId: 'user-1', type: 'crypto' });
    });
  });

  describe('listInvestmentsSchema', () => {
    it('includeRedeemed: "false" vira false e "true" vira true', () => {
      expect(listInvestmentsSchema.parse({ includeRedeemed: 'false' }).includeRedeemed).toBe(false);
      expect(listInvestmentsSchema.parse({ includeRedeemed: 'true' }).includeRedeemed).toBe(true);
      expect(listInvestmentsSchema.parse({}).includeRedeemed).toBe(false);
    });

    it('aplica trim e descarta busca vazia', () => {
      const parsed = listInvestmentsSchema.parse({ search: '  xp  ', institution: '   ' });

      expect(parsed.search).toBe('xp');
      expect(parsed.institution).toBeUndefined();
    });

    it('e idempotente: o Fastify ja parseia a query e o controller parseia de novo', () => {
      const once = listInvestmentsSchema.parse({ includeRedeemed: 'true', search: ' xp ', type: 'funds' });

      expect(listInvestmentsSchema.parse(once)).toEqual(once);
      expect(listInvestmentsSchema.parse(listInvestmentsSchema.parse({}))).toEqual(listInvestmentsSchema.parse({}));
    });

    it('rejeita tipo de alocacao e status fora do dominio', () => {
      expect(() => listInvestmentsSchema.parse({ type: 'imoveis' })).toThrow();
      expect(() => listInvestmentsSchema.parse({ status: 'cancelado' })).toThrow();
    });

    it('rejeita includeRedeemed invalido', () => {
      expect(() => listInvestmentsSchema.parse({ includeRedeemed: 'talvez' })).toThrow();
    });
  });

  it('should list investments with pagination metadata', async () => {
    prismaMock.investment.findMany.mockResolvedValue([
      {
        id: 'inv-1',
        userId: 'user-1',
        name: 'Tesouro',
        type: 'fixed_income',
        institution: 'XP',
        amount: '1000',
        currentValue: '1200',
        startDate: new Date('2026-01-01'),
        endDate: null,
        rate: '12.5',
        rateType: 'prefixado',
        status: 'active',
        description: null,
      },
    ]);
    prismaMock.investment.count.mockResolvedValue(1);

    const result = await service.list('user-1', {
      page: 1,
      limit: 10,
      type: 'fixed_income',
      status: 'active',
      includeRedeemed: false,
    });

    expect(prismaMock.investment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', type: 'fixed_income', status: 'active' },
        skip: 0,
        take: 10,
      }),
    );
    expect(result.meta).toEqual({ page: 1, limit: 10, total: 1 });
    expect(result.data[0]).toMatchObject({
      amount: 1000,
      currentValue: 1200,
      current_value: 1200,
    });
  });

  it('should default current value to amount on create', async () => {
    prismaMock.investment.create.mockResolvedValue({
      id: 'inv-1',
      userId: 'user-1',
      name: 'Tesouro',
      type: 'fixed_income',
      institution: 'XP',
      amount: '1000',
      currentValue: '1000',
      startDate: new Date('2026-01-01'),
      endDate: null,
      rate: null,
      rateType: null,
      status: 'active',
      description: null,
    });

    await service.create('user-1', {
      name: 'Tesouro',
      type: 'fixed_income',
      institution: 'XP',
      amount: 1000,
      status: 'active',
    });

    expect(prismaMock.investment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentValue: 1000,
        }),
      }),
    );
  });

  it('grava o vínculo com a instituição do core e devolve institution_id', async () => {
    const institutionId = '33333333-3333-4333-8333-333333333333';
    prismaMock.investment.create.mockResolvedValue({
      id: 'inv-1', userId: 'user-1', name: 'CDB', type: 'fixed_income', institution: 'XP', institutionId,
      amount: '1000', currentValue: '1000', startDate: new Date('2026-01-01'), status: 'active',
    });
    prismaMock.investment.findFirst.mockResolvedValue({ source: 'manual' });
    prismaMock.investment.updateMany.mockResolvedValue({ count: 1 });

    const created = await service.create('user-1', {
      name: 'CDB', type: 'fixed_income', institution: 'XP', institution_id: institutionId, amount: 1000, status: 'active',
    });

    expect(prismaMock.investment.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ institution: 'XP', institutionId }) }),
    );
    expect(created).toMatchObject({ institutionId, institution_id: institutionId });

    await service.update('inv-1', 'user-1', { institution: 'Itaú', institution_id: null });
    expect(prismaMock.investment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ institution: 'Itaú', institutionId: null }) }),
    );
  });

  it('grava a conta de investimentos e devolve account_id', async () => {
    const accountId = '44444444-4444-4444-8444-444444444444';
    prismaMock.investment.create.mockResolvedValue({
      id: 'inv-1', userId: 'user-1', name: 'CDB', type: 'fixed_income', institution: 'XP', accountId,
      amount: '1000', currentValue: '1000', startDate: new Date('2026-01-01'), status: 'active',
    });
    prismaMock.investment.findFirst.mockResolvedValue({ source: 'manual' });
    prismaMock.investment.updateMany.mockResolvedValue({ count: 1 });

    const created = await service.create('user-1', {
      name: 'CDB', type: 'fixed_income', institution: 'XP', account_id: accountId, amount: 1000, status: 'active',
    });

    expect(prismaMock.investment.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accountId }) }),
    );
    expect(created).toMatchObject({ accountId, account_id: accountId });

    await service.update('inv-1', 'user-1', { account_id: null });
    expect(prismaMock.investment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accountId: null }) }),
    );
  });

  it('conta as posições de uma conta de investimentos, de qualquer status', async () => {
    prismaMock.investment.count.mockResolvedValue(4);

    await expect(service.countByAccount('user-1', 'acc-1')).resolves.toBe(4);
    expect(prismaMock.investment.count).toHaveBeenCalledWith({ where: { userId: 'user-1', accountId: 'acc-1' } });
  });

  it('should return an investment by id', async () => {
    prismaMock.investment.findFirst.mockResolvedValue({
      id: 'inv-1',
      userId: 'user-1',
      name: 'Tesouro',
      type: 'fixed_income',
      institution: 'XP',
      amount: '1000',
      currentValue: '1200',
      startDate: new Date('2026-01-01'),
      endDate: null,
      rate: null,
      rateType: null,
      status: 'active',
      description: null,
    });

    const result = await service.getById('inv-1', 'user-1');

    expect(result).toMatchObject({ id: 'inv-1', amount: 1000, currentValue: 1200 });
  });

  it('should update an investment and reload it', async () => {
    prismaMock.investment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.investment.findFirst.mockResolvedValue({
      id: 'inv-1',
      userId: 'user-1',
      name: 'Atualizado',
      type: 'fixed_income',
      institution: 'XP',
      amount: '1000',
      currentValue: '1100',
      startDate: new Date('2026-01-01'),
      endDate: null,
      rate: null,
      rateType: null,
      status: 'active',
      description: null,
    });

    const result = await service.update('inv-1', 'user-1', { name: 'Atualizado' });

    expect(result).toMatchObject({ id: 'inv-1', name: 'Atualizado' });
  });

  it('should return notFound when update affects no rows', async () => {
    prismaMock.investment.updateMany.mockResolvedValue({ count: 0 });

    const result = await service.update('inv-1', 'user-1', { name: 'Novo' });

    expect(result).toEqual({ notFound: true });
  });

  it('should return notFound when deleting a missing investment', async () => {
    prismaMock.investment.deleteMany.mockResolvedValue({ count: 0 });

    const result = await service.delete('inv-1', 'user-1');

    expect(result).toEqual({ notFound: true });
  });

  it('should calculate investment summary', async () => {
    prismaMock.investment.findMany.mockResolvedValue([
      { amount: '100', currentValue: '120', type: 'fixed_income', institution: 'XP', accountId: 'acc-1' },
      { amount: '50', currentValue: null, type: 'crypto', institution: null, accountId: null },
      { amount: '10', currentValue: '15', type: 'funds', institution: 'XP', accountId: 'acc-1' },
    ]);

    const result = await service.summary('user-1');

    expect(result).toEqual({
      totalInvested: 160,
      totalCurrentValue: 185,
      totalReturns: 25,
      returnPercentage: 15.63,
      byType: {
        fixed_income: { invested: 100, current: 120 },
        crypto: { invested: 50, current: 50 },
        funds: { invested: 10, current: 15 },
      },
      byInstitution: {
        XP: { invested: 110, current: 135 },
        Outros: { invested: 50, current: 50 },
      },
      // Só o que está atrelado a uma conta de investimentos; posições sem conta ficam de fora.
      byAccount: {
        'acc-1': { invested: 110, current: 135 },
      },
      count: 3,
    });
  });
});
