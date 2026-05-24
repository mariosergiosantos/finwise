import { FinancingService } from './financing.service';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    financing: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const USER_ID = 'user-1';

const baseFinancing = {
  id: MOCK_ID,
  userId: USER_ID,
  name: 'Test Financing',
  type: 'personal',
  institution: 'Bank',
  totalAmount: 10000,
  outstandingAmount: 8000,
  monthlyPayment: 500,
  interestRate: 3.5,
  installmentsTotal: 12,
  installmentsPaid: 2,
  startDate: new Date('2026-01-01'),
  endDate: new Date('2027-01-01'),
  status: 'active',
  description: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('FinancingService', () => {
  const service = new FinancingService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('list', () => {
    it('should return paginated financings with mapped snake_case fields', async () => {
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([baseFinancing]);
      (prisma.financing.count as jest.Mock).mockResolvedValue(1);

      const result = await service.list(USER_ID, { page: 1, limit: 10 });

      expect(prisma.financing.findMany).toHaveBeenCalledWith({
        where: { userId: USER_ID },
        orderBy: { startDate: 'desc' },
        skip: 0,
        take: 10,
      });
      expect(prisma.financing.count).toHaveBeenCalledWith({ where: { userId: USER_ID } });
      expect(result.meta).toEqual({ page: 1, limit: 10, total: 1 });
      expect(result.data[0]).toMatchObject({
        start_date: baseFinancing.startDate,
        end_date: baseFinancing.endDate,
        total_amount: 10000,
        outstanding_amount: 8000,
        monthly_payment: 500,
        interest_rate: 3.5,
        installments_total: 12,
        installments_paid: 2,
      });
    });

    it('should apply skip correctly for page 2', async () => {
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.financing.count as jest.Mock).mockResolvedValue(0);

      await service.list(USER_ID, { page: 2, limit: 5 });

      expect(prisma.financing.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 5, take: 5 }),
      );
    });

    it('should filter by type when provided', async () => {
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.financing.count as jest.Mock).mockResolvedValue(0);

      await service.list(USER_ID, { page: 1, limit: 10, type: 'personal' });

      expect(prisma.financing.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ type: 'personal' }),
        }),
      );
    });

    it('should filter by status when provided', async () => {
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.financing.count as jest.Mock).mockResolvedValue(0);

      await service.list(USER_ID, { page: 1, limit: 10, status: 'active' });

      expect(prisma.financing.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: 'active' }),
        }),
      );
    });

    it('should map interestRate to null when absent', async () => {
      const financing = { ...baseFinancing, interestRate: null };
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([financing]);
      (prisma.financing.count as jest.Mock).mockResolvedValue(1);

      const result = await service.list(USER_ID, { page: 1, limit: 10 });

      expect(result.data[0].interest_rate).toBeNull();
    });
  });

  describe('getById', () => {
    it('should return mapped financing when found', async () => {
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(baseFinancing);

      const result = await service.getById(MOCK_ID, USER_ID);

      expect(prisma.financing.findFirst).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: USER_ID },
      });
      expect(result).not.toBeNull();
      expect(result!.start_date).toEqual(baseFinancing.startDate);
      expect(result!.total_amount).toBe(10000);
      expect(result!.interest_rate).toBe(3.5);
    });

    it('should return null when financing not found', async () => {
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.getById('nonexistent', USER_ID);

      expect(result).toBeNull();
    });

    it('should map interest_rate to null when interestRate is null', async () => {
      const financing = { ...baseFinancing, interestRate: null };
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(financing);

      const result = await service.getById(MOCK_ID, USER_ID);

      expect(result!.interest_rate).toBeNull();
    });
  });

  describe('create', () => {
    it('should create financing with all fields and return mapped result', async () => {
      const body = {
        name: 'New Financing',
        type: 'personal',
        institution: 'Bank',
        total_amount: 50000,
        outstanding_amount: 45000,
        monthly_payment: 1000,
        interest_rate: 5.5,
        installments_total: 24,
        installments_paid: 5,
        start_date: '2026-01-01',
        end_date: '2028-01-01',
        status: 'active' as const,
        description: 'A financing',
      };

      const createdRecord = {
        ...baseFinancing,
        name: 'New Financing',
        totalAmount: 50000,
        outstandingAmount: 45000,
        monthlyPayment: 1000,
        interestRate: 5.5,
        installmentsTotal: 24,
        installmentsPaid: 5,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2028-01-01'),
        description: 'A financing',
      };

      (prisma.financing.create as jest.Mock).mockResolvedValue(createdRecord);

      const result = await service.create(USER_ID, body);

      expect(prisma.financing.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: USER_ID,
          name: 'New Financing',
          totalAmount: 50000,
          outstandingAmount: 45000,
          monthlyPayment: 1000,
          interestRate: 5.5,
          installmentsTotal: 24,
          installmentsPaid: 5,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2028-01-01'),
        }),
      });
      expect(result.total_amount).toBe(50000);
      expect(result.outstanding_amount).toBe(45000);
      expect(result.interest_rate).toBe(5.5);
      expect(result.start_date).toEqual(new Date('2026-01-01'));
    });

    it('should default outstanding_amount to total_amount when not provided', async () => {
      const body = {
        name: 'No Outstanding',
        type: 'personal',
        institution: 'Bank',
        total_amount: 20000,
        monthly_payment: 500,
        interest_rate: 3,
        installments_total: 12,
        installments_paid: 0,
        start_date: '2026-01-01',
        end_date: '2027-01-01',
        status: 'active' as const,
      };

      (prisma.financing.create as jest.Mock).mockResolvedValue(baseFinancing);

      await service.create(USER_ID, body);

      expect(prisma.financing.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ outstandingAmount: 20000 }),
        }),
      );
    });

    it('should default installmentsPaid to 0 when installments_paid is explicitly 0', async () => {
      const body = {
        name: 'Default Paid',
        type: 'vehicle',
        institution: 'Finance Co',
        total_amount: 15000,
        monthly_payment: 300,
        interest_rate: 2,
        installments_total: 36,
        installments_paid: 0,
        start_date: '2026-01-01',
        end_date: '2029-01-01',
        status: 'active' as const,
      };

      (prisma.financing.create as jest.Mock).mockResolvedValue(baseFinancing);

      await service.create(USER_ID, body);

      expect(prisma.financing.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ installmentsPaid: 0 }),
        }),
      );
    });

    it('should default startDate to today when start_date not provided', async () => {
      const body = {
        name: 'No Date',
        type: 'personal',
        institution: 'Bank',
        total_amount: 10000,
        monthly_payment: 500,
        interest_rate: 3,
        installments_total: 12,
        installments_paid: 0,
        end_date: '2027-01-01',
        status: 'active' as const,
      };

      (prisma.financing.create as jest.Mock).mockResolvedValue(baseFinancing);

      await service.create(USER_ID, body as any);

      const callArg = (prisma.financing.create as jest.Mock).mock.calls[0][0];
      expect(callArg.data.startDate).toBeInstanceOf(Date);
    });
  });

  describe('update', () => {
    it('should return mapped financing on success', async () => {
      const updatedRecord = { ...baseFinancing, name: 'Updated Name' };
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(baseFinancing);
      (prisma.financing.update as jest.Mock).mockResolvedValue(updatedRecord);

      const result = await service.update(MOCK_ID, USER_ID, { name: 'Updated Name' });

      expect(prisma.financing.findFirst).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: USER_ID },
      });
      expect(prisma.financing.update).toHaveBeenCalledWith({
        where: { id: MOCK_ID },
        data: expect.objectContaining({ name: 'Updated Name' }),
      });
      expect('notFound' in result).toBe(false);
      const mapped = result as any;
      expect(mapped.name).toBe('Updated Name');
    });

    it('should return { notFound: true } when financing not found', async () => {
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.update(MOCK_ID, USER_ID, { name: 'X' });

      expect(result).toEqual({ notFound: true });
      expect(prisma.financing.update).not.toHaveBeenCalled();
    });

    it('should convert start_date and end_date strings to Date objects', async () => {
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(baseFinancing);
      (prisma.financing.update as jest.Mock).mockResolvedValue(baseFinancing);

      await service.update(MOCK_ID, USER_ID, {
        start_date: '2026-01-01',
        end_date: '2028-01-01',
        outstanding_amount: 7000,
      });

      const updateCall = (prisma.financing.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.startDate).toEqual(new Date('2026-01-01'));
      expect(updateCall.data.endDate).toEqual(new Date('2028-01-01'));
      expect(updateCall.data.outstandingAmount).toBe(7000);
    });
  });

  describe('delete', () => {
    it('should return { ok: true } when financing deleted', async () => {
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(baseFinancing);
      (prisma.financing.delete as jest.Mock).mockResolvedValue(baseFinancing);

      const result = await service.delete(MOCK_ID, USER_ID);

      expect(prisma.financing.findFirst).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: USER_ID },
      });
      expect(prisma.financing.delete).toHaveBeenCalledWith({ where: { id: MOCK_ID } });
      expect(result).toEqual({ ok: true });
    });

    it('should return { notFound: true } when financing not found', async () => {
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.delete(MOCK_ID, USER_ID);

      expect(result).toEqual({ notFound: true });
      expect(prisma.financing.delete).not.toHaveBeenCalled();
    });
  });

  describe('summary', () => {
    it('should return correct summary calculations', async () => {
      const mockData = [
        {
          totalAmount: 10000,
          outstandingAmount: 8000,
          monthlyPayment: 500,
          type: 'personal',
          status: 'active',
          installmentsTotal: 20,
          installmentsPaid: 4,
        },
        {
          totalAmount: 5000,
          outstandingAmount: 3000,
          monthlyPayment: 250,
          type: 'vehicle',
          status: 'active',
          installmentsTotal: 10,
          installmentsPaid: 4,
        },
      ];
      (prisma.financing.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(prisma.financing.findMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, status: 'active' },
        select: {
          totalAmount: true,
          outstandingAmount: true,
          monthlyPayment: true,
          type: true,
          status: true,
          installmentsTotal: true,
          installmentsPaid: true,
        },
      });
      expect(result.totalDebt).toBe(11000);
      expect(result.totalMonthlyPayment).toBe(750);
      expect(result.totalOriginalAmount).toBe(15000);
      expect(result.totalPaid).toBe(4000); // totalOriginalAmount - totalDebt
      expect(result.totalInstallmentsRemaining).toBe(22); // (20-4) + (10-4)
      expect(result.count).toBe(2);
    });

    it('should return all zeros for empty financings list', async () => {
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.summary(USER_ID);

      expect(result.totalDebt).toBe(0);
      expect(result.totalMonthlyPayment).toBe(0);
      expect(result.totalOriginalAmount).toBe(0);
      expect(result.totalPaid).toBe(0);
      expect(result.totalInstallmentsRemaining).toBe(0);
      expect(result.byType).toEqual({});
      expect(result.count).toBe(0);
    });

    it('should handle null amounts with || 0 fallback', async () => {
      const mockData = [
        {
          totalAmount: null,
          outstandingAmount: null,
          monthlyPayment: null,
          type: 'personal',
          status: 'active',
          installmentsTotal: 10,
          installmentsPaid: 5,
        },
        {
          totalAmount: 5000,
          outstandingAmount: 3000,
          monthlyPayment: 250,
          type: 'personal',
          status: 'active',
          installmentsTotal: 20,
          installmentsPaid: 10,
        },
      ];
      (prisma.financing.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(result.totalDebt).toBe(3000);
      expect(result.totalMonthlyPayment).toBe(250);
      expect(result.byType.personal.total).toBe(5000);
      expect(result.byType.personal.outstanding).toBe(3000);
    });

    it('should accumulate byType for existing type key', async () => {
      const mockData = [
        { totalAmount: 1000, outstandingAmount: 800, monthlyPayment: 100, type: 'personal', status: 'active', installmentsTotal: 10, installmentsPaid: 2 },
        { totalAmount: 2000, outstandingAmount: 1500, monthlyPayment: 200, type: 'personal', status: 'active', installmentsTotal: 20, installmentsPaid: 4 },
        { totalAmount: 500, outstandingAmount: 400, monthlyPayment: 50, type: 'vehicle', status: 'active', installmentsTotal: 5, installmentsPaid: 1 },
      ];
      (prisma.financing.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(result.byType.personal.total).toBe(3000);
      expect(result.byType.personal.outstanding).toBe(2300);
      expect(result.byType.personal.monthly).toBe(300);
      expect(result.byType.vehicle.total).toBe(500);
      expect(result.byType.vehicle.outstanding).toBe(400);
    });

    it('totalPaid should equal totalOriginalAmount minus totalDebt', async () => {
      const mockData = [
        { totalAmount: 10000, outstandingAmount: 6000, monthlyPayment: 500, type: 'personal', status: 'active', installmentsTotal: 12, installmentsPaid: 4 },
      ];
      (prisma.financing.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(result.totalPaid).toBe(4000); // 10000 - 6000
    });
  });

  describe('payInstallment', () => {
    it('should increment installmentsPaid and reduce outstandingAmount', async () => {
      const financing = {
        ...baseFinancing,
        installmentsPaid: 5,
        installmentsTotal: 10,
        outstandingAmount: 5000,
        monthlyPayment: 500,
        status: 'active',
      };

      const updatedRecord = {
        ...baseFinancing,
        installmentsPaid: 6,
        outstandingAmount: 4500,
        status: 'active',
      };

      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(financing);
      (prisma.financing.update as jest.Mock).mockResolvedValue(updatedRecord);

      const result = await service.payInstallment(MOCK_ID, USER_ID);

      expect(prisma.financing.findFirst).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: USER_ID },
      });
      expect(prisma.financing.update).toHaveBeenCalledWith({
        where: { id: MOCK_ID },
        data: {
          installmentsPaid: 6,
          outstandingAmount: 4500,
          status: 'active',
        },
      });
      expect('notFound' in result).toBe(false);
      const mapped = result as any;
      expect(mapped.installments_paid).toBe(6);
    });

    it('should set status to paid_off when last installment is paid', async () => {
      const financing = {
        ...baseFinancing,
        installmentsPaid: 11,
        installmentsTotal: 12,
        outstandingAmount: 500,
        monthlyPayment: 500,
        status: 'active',
      };

      const updatedRecord = {
        ...baseFinancing,
        installmentsPaid: 12,
        outstandingAmount: 0,
        status: 'paid_off',
      };

      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(financing);
      (prisma.financing.update as jest.Mock).mockResolvedValue(updatedRecord);

      await service.payInstallment(MOCK_ID, USER_ID);

      const updateCall = (prisma.financing.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.status).toBe('paid_off');
      expect(updateCall.data.outstandingAmount).toBe(0);
    });

    it('should not let outstandingAmount go below 0 (Math.max floor)', async () => {
      const financing = {
        ...baseFinancing,
        installmentsPaid: 9,
        installmentsTotal: 10,
        outstandingAmount: 100,
        monthlyPayment: 500, // payment > outstanding
        status: 'active',
      };

      const updatedRecord = {
        ...baseFinancing,
        installmentsPaid: 10,
        outstandingAmount: 0,
        status: 'paid_off',
      };

      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(financing);
      (prisma.financing.update as jest.Mock).mockResolvedValue(updatedRecord);

      await service.payInstallment(MOCK_ID, USER_ID);

      const updateCall = (prisma.financing.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.outstandingAmount).toBe(0);
    });

    it('should return { notFound: true } when financing not found', async () => {
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.payInstallment(MOCK_ID, USER_ID);

      expect(result).toEqual({ notFound: true });
      expect(prisma.financing.update).not.toHaveBeenCalled();
    });

    it('should return notFound when financing is already paid_off', async () => {
      (prisma.financing.findFirst as jest.Mock).mockResolvedValue({
        id: MOCK_ID,
        installmentsPaid: 12,
        installmentsTotal: 12,
        outstandingAmount: 0,
        monthlyPayment: 500,
        status: 'paid_off',
      });

      const result = await service.payInstallment(MOCK_ID, 'user-1');
      expect(result).toEqual({ notFound: true });
      expect(prisma.financing.update).not.toHaveBeenCalled();
    });
  });
});
