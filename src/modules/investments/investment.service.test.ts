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
import { InvestmentService } from './investment.service';

const prismaMock = prisma as any;
const service = new InvestmentService();

describe('InvestmentService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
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
      { amount: '100', currentValue: '120', type: 'fixed_income', institution: 'XP' },
      { amount: '50', currentValue: null, type: 'crypto', institution: null },
    ]);

    const result = await service.summary('user-1');

    expect(result).toEqual({
      totalInvested: 150,
      totalCurrentValue: 170,
      totalReturns: 20,
      returnPercentage: 13.33,
      byType: {
        fixed_income: { invested: 100, current: 120 },
        crypto: { invested: 50, current: 50 },
      },
      byInstitution: {
        XP: { invested: 100, current: 120 },
        Outros: { invested: 50, current: 50 },
      },
      count: 2,
    });
  });
});
