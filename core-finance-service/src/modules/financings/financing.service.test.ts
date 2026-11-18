jest.mock('../../lib/prisma', () => ({
  prisma: {
    financing: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
      update: jest.fn(),
    },
    institution: { count: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { FinancingService } from './financing.service';

const prismaMock = prisma as any;
const service = new FinancingService();

describe('FinancingService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should list financings with pagination', async () => {
    prismaMock.financing.findMany.mockResolvedValue([
      {
        id: 'fin-1',
        userId: 'user-1',
        name: 'Casa',
        type: 'real_estate',
        institution: 'Banco',
        totalAmount: '1000',
        outstandingAmount: '700',
        monthlyPayment: '100',
        interestRate: '1.2',
        installmentsTotal: 10,
        installmentsPaid: 3,
        startDate: new Date('2026-01-01'),
        endDate: null,
        status: 'active',
        description: null,
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
      },
    ]);
    prismaMock.financing.count.mockResolvedValue(1);

    const result = await service.list('user-1', {
      scope: 'self',
      page: 1,
      limit: 10,
      type: 'real_estate',
      status: 'active',
    });

    expect(result.meta).toEqual({ page: 1, limit: 10, total: 1 });
    expect(result.data[0]).toMatchObject({ totalAmount: 1000, outstandingAmount: 700 });
  });

  it('should create a financing defaulting outstanding amount to total amount', async () => {
    prismaMock.financing.create.mockResolvedValue({
      id: 'fin-1',
      userId: 'user-1',
      name: 'Casa',
      type: 'real_estate',
      institution: 'Banco',
      totalAmount: '1000',
      outstandingAmount: '1000',
      monthlyPayment: '100',
      interestRate: null,
      installmentsTotal: 10,
      installmentsPaid: 0,
      startDate: new Date('2026-01-01'),
      endDate: null,
      status: 'active',
      description: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    });

    await service.create('user-1', {
      name: 'Casa',
      type: 'real_estate',
      institution: 'Banco',
      total_amount: 1000,
      monthly_payment: 100,
      installments_total: 10,
      start_date: '2026-01-01',
      status: 'active',
    });

    expect(prismaMock.financing.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          outstandingAmount: 1000,
        }),
      }),
    );
  });

  it('grava o vínculo com a instituição do core e devolve institution_id', async () => {
    const institutionId = '33333333-3333-4333-8333-333333333333';
    prismaMock.institution.count.mockResolvedValue(1);
    prismaMock.financing.create.mockResolvedValue({
      id: 'fin-1', userId: 'user-1', name: 'Casa', type: 'real_estate', institution: 'Caixa', institutionId,
      totalAmount: '1000', outstandingAmount: '1000', monthlyPayment: '100', installmentsTotal: 10, installmentsPaid: 0,
      startDate: new Date('2026-01-01'), status: 'active',
    });

    const created = await service.create('user-1', {
      name: 'Casa', type: 'real_estate', institution: 'Caixa', institution_id: institutionId,
      total_amount: 1000, monthly_payment: 100, installments_total: 10,
    } as any);

    expect(prismaMock.financing.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ institution: 'Caixa', institutionId }) }),
    );
    expect(created).toMatchObject({ institutionId, institution_id: institutionId });
  });

  it('should return financing by id', async () => {
    prismaMock.financing.findFirst.mockResolvedValue({
      id: 'fin-1',
      userId: 'user-1',
      name: 'Casa',
      type: 'real_estate',
      institution: 'Banco',
      totalAmount: '1000',
      outstandingAmount: '700',
      monthlyPayment: '100',
      interestRate: '1.2',
      installmentsTotal: 10,
      installmentsPaid: 3,
      startDate: new Date('2026-01-01'),
      endDate: null,
      status: 'active',
      description: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    });

    const result = await service.getById('fin-1', 'user-1');

    expect(result).toMatchObject({ id: 'fin-1', totalAmount: 1000 });
  });

  it('should update a financing and reload it', async () => {
    prismaMock.financing.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.financing.findFirst.mockResolvedValue({
      id: 'fin-1',
      userId: 'user-1',
      name: 'Casa 2',
      type: 'real_estate',
      institution: 'Banco',
      totalAmount: '1000',
      outstandingAmount: '700',
      monthlyPayment: '100',
      interestRate: '1.2',
      installmentsTotal: 10,
      installmentsPaid: 3,
      startDate: new Date('2026-01-01'),
      endDate: null,
      status: 'active',
      description: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    });

    const result = await service.update('fin-1', 'user-1', { name: 'Casa 2' });

    expect(result).toMatchObject({ id: 'fin-1', name: 'Casa 2' });
  });

  it('should return notFound when delete affects no rows', async () => {
    prismaMock.financing.deleteMany.mockResolvedValue({ count: 0 });

    const result = await service.delete('fin-1', 'user-1');

    expect(result).toEqual({ notFound: true });
  });

  it('should calculate financing summary', async () => {
    prismaMock.financing.findMany.mockResolvedValue([
      {
        totalAmount: '1000',
        outstandingAmount: '400',
        monthlyPayment: '100',
        type: 'personal',
        installmentsTotal: 10,
        installmentsPaid: 6,
      },
      {
        totalAmount: '500',
        outstandingAmount: '200',
        monthlyPayment: '50',
        type: 'vehicle',
        installmentsTotal: 5,
        installmentsPaid: 3,
      },
    ]);

    const result = await service.summary('user-1');

    expect(result).toEqual({
      totalDebt: 600,
      totalMonthlyPayment: 150,
      totalOriginalAmount: 1500,
      totalPaid: 900,
      totalInstallmentsRemaining: 6,
      byType: {
        personal: { total: 1000, outstanding: 400, monthly: 100 },
        vehicle: { total: 500, outstanding: 200, monthly: 50 },
      },
      count: 2,
    });
  });

  it('should accumulate byType totals across multiple financings of the same type', async () => {
    prismaMock.financing.findMany.mockResolvedValue([
      {
        totalAmount: '1000',
        outstandingAmount: '400',
        monthlyPayment: '100',
        type: 'personal',
        installmentsTotal: 10,
        installmentsPaid: 6,
      },
      {
        totalAmount: '300',
        outstandingAmount: '150',
        monthlyPayment: '30',
        type: 'personal',
        installmentsTotal: 10,
        installmentsPaid: 5,
      },
    ]);

    const result = await service.summary('user-1');

    expect(result.byType).toEqual({
      personal: { total: 1300, outstanding: 550, monthly: 130 },
    });
  });

  it('should mark financing as paid_off on last installment', async () => {
    prismaMock.financing.findFirst.mockResolvedValue({
      id: 'fin-1',
      userId: 'user-1',
      name: 'Carro',
      type: 'vehicle',
      institution: 'Banco',
      totalAmount: '1000',
      outstandingAmount: '100',
      monthlyPayment: '100',
      interestRate: '1.2',
      installmentsTotal: 10,
      installmentsPaid: 9,
      startDate: new Date('2026-01-01'),
      endDate: null,
      status: 'active',
      description: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    });
    prismaMock.financing.update.mockResolvedValue({
      id: 'fin-1',
      userId: 'user-1',
      name: 'Carro',
      type: 'vehicle',
      institution: 'Banco',
      totalAmount: '1000',
      outstandingAmount: '0',
      monthlyPayment: '100',
      interestRate: '1.2',
      installmentsTotal: 10,
      installmentsPaid: 10,
      startDate: new Date('2026-01-01'),
      endDate: null,
      status: 'paid_off',
      description: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    });

    const result = await service.payInstallment('fin-1', 'user-1');

    expect(prismaMock.financing.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          installmentsPaid: 10,
          outstandingAmount: 0,
          status: 'paid_off',
        }),
      }),
    );
    expect(result).toMatchObject({ status: 'paid_off', outstandingAmount: 0 });
  });

  it('should keep status active and floor outstanding at zero when the installment overpays the remaining balance', async () => {
    prismaMock.financing.findFirst.mockResolvedValue({
      id: 'fin-1',
      userId: 'user-1',
      name: 'Carro',
      type: 'vehicle',
      institution: 'Banco',
      totalAmount: '1000',
      outstandingAmount: '50',
      monthlyPayment: '100',
      interestRate: '1.2',
      installmentsTotal: 10,
      installmentsPaid: 5,
      startDate: new Date('2026-01-01'),
      endDate: null,
      status: 'active',
      description: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    });
    prismaMock.financing.update.mockResolvedValue({
      id: 'fin-1',
      userId: 'user-1',
      name: 'Carro',
      type: 'vehicle',
      institution: 'Banco',
      totalAmount: '1000',
      outstandingAmount: '0',
      monthlyPayment: '100',
      interestRate: '1.2',
      installmentsTotal: 10,
      installmentsPaid: 6,
      startDate: new Date('2026-01-01'),
      endDate: null,
      status: 'active',
      description: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    });

    await service.payInstallment('fin-1', 'user-1');

    expect(prismaMock.financing.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          installmentsPaid: 6,
          outstandingAmount: 0,
          status: 'active',
        }),
      }),
    );
  });

  it('should return notFound when financing is not active', async () => {
    prismaMock.financing.findFirst.mockResolvedValue({
      id: 'fin-1',
      status: 'paid_off',
    });

    const result = await service.payInstallment('fin-1', 'user-1');

    expect(result).toEqual({ notFound: true });
  });
});

describe('FinancingService: instituição vinculada é do próprio usuário', () => {
  const OTHER_INSTITUTION = '22222222-2222-4222-8222-222222222222';
  const body = {
    name: 'Carro',
    type: 'vehicle' as const,
    total_amount: 50000,
    monthly_payment: 900,
    installments_total: 48,
    installments_paid: 0,
    start_date: '2026-01-15',
    status: 'active' as const,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.institution.count.mockResolvedValue(0);
  });

  it('create com institution_id de outro usuário é recusado com 400 e não grava', async () => {
    await expect(service.create('user-1', { ...body, institution_id: OTHER_INSTITUTION })).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(prismaMock.institution.count).toHaveBeenCalledWith({ where: { userId: 'user-1', id: OTHER_INSTITUTION } });
    expect(prismaMock.financing.create).not.toHaveBeenCalled();
  });

  it('update com institution_id de outro usuário é recusado e não atualiza', async () => {
    await expect(service.update('fin-1', 'user-1', { institution_id: OTHER_INSTITUTION })).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(prismaMock.financing.updateMany).not.toHaveBeenCalled();
  });

  it('create com instituição do próprio usuário grava o vínculo', async () => {
    prismaMock.institution.count.mockResolvedValue(1);
    prismaMock.financing.create.mockResolvedValue({ id: 'fin-1', userId: 'user-1', ...body, institutionId: OTHER_INSTITUTION });

    await service.create('user-1', { ...body, institution_id: OTHER_INSTITUTION });

    expect(prismaMock.financing.create.mock.calls[0][0].data).toMatchObject({ institutionId: OTHER_INSTITUTION });
  });

  it('create sem instituição não consulta o banco por ela', async () => {
    prismaMock.financing.create.mockResolvedValue({ id: 'fin-1', userId: 'user-1', ...body });

    await service.create('user-1', body);

    expect(prismaMock.institution.count).not.toHaveBeenCalled();
  });
});
