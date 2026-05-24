import { InvestmentService } from './investment.service';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    investment: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}));

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const USER_ID = 'user-1';

const baseInvestment = {
  id: MOCK_ID,
  userId: USER_ID,
  name: 'Test Investment',
  type: 'fixed_income',
  institution: 'Bank',
  amount: 1000,
  currentValue: 1100,
  startDate: new Date('2026-01-01'),
  endDate: null,
  rate: null,
  rateType: null,
  status: 'active',
  description: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('InvestmentService', () => {
  const service = new InvestmentService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('list', () => {
    it('should return paginated investments with mapped snake_case fields', async () => {
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([baseInvestment]);
      (prisma.investment.count as jest.Mock).mockResolvedValue(1);

      const result = await service.list(USER_ID, { page: 1, limit: 10 });

      expect(prisma.investment.findMany).toHaveBeenCalledWith({
        where: { userId: USER_ID },
        orderBy: { startDate: 'desc' },
        skip: 0,
        take: 10,
      });
      expect(prisma.investment.count).toHaveBeenCalledWith({ where: { userId: USER_ID } });
      expect(result.meta).toEqual({ page: 1, limit: 10, total: 1 });
      expect(result.data[0]).toMatchObject({
        start_date: baseInvestment.startDate,
        end_date: null,
        rate_type: null,
        amount: 1000,
        currentValue: 1100,
      });
    });

    it('should apply skip correctly for page 2', async () => {
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.investment.count as jest.Mock).mockResolvedValue(0);

      await service.list(USER_ID, { page: 2, limit: 5 });

      expect(prisma.investment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 5, take: 5 }),
      );
    });

    it('should filter by type when provided', async () => {
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.investment.count as jest.Mock).mockResolvedValue(0);

      await service.list(USER_ID, { page: 1, limit: 10, type: 'fixed_income' });

      expect(prisma.investment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ type: 'fixed_income' }),
        }),
      );
    });

    it('should filter by status when provided', async () => {
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.investment.count as jest.Mock).mockResolvedValue(0);

      await service.list(USER_ID, { page: 1, limit: 10, status: 'active' });

      expect(prisma.investment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: 'active' }),
        }),
      );
    });
  });

  describe('getById', () => {
    it('should return mapped investment when found', async () => {
      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(baseInvestment);

      const result = await service.getById(MOCK_ID, USER_ID);

      expect(prisma.investment.findUnique).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: USER_ID },
      });
      expect(result).not.toBeNull();
      expect(result!.start_date).toEqual(baseInvestment.startDate);
      expect(result!.amount).toBe(1000);
    });

    it('should return null when investment not found', async () => {
      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.getById('nonexistent', USER_ID);

      expect(result).toBeNull();
    });
  });

  describe('create', () => {
    it('should create investment with all fields and return mapped result', async () => {
      const body = {
        name: 'New Investment',
        type: 'fixed_income',
        institution: 'Bank',
        amount: 5000,
        current_value: 5200,
        start_date: '2026-01-01',
        end_date: '2027-01-01',
        rate: 10,
        rate_type: 'prefixed',
        status: 'active' as const,
        description: 'A description',
      };

      const createdRecord = {
        ...baseInvestment,
        amount: 5000,
        currentValue: 5200,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2027-01-01'),
        rate: 10,
        rateType: 'prefixed',
      };

      (prisma.investment.create as jest.Mock).mockResolvedValue(createdRecord);

      const result = await service.create(USER_ID, body);

      expect(prisma.investment.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: USER_ID,
          name: 'New Investment',
          amount: 5000,
          currentValue: 5200,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2027-01-01'),
        }),
      });
      expect(result.amount).toBe(5000);
      expect(result.current_value).toBe(5200);
      expect(result.start_date).toEqual(new Date('2026-01-01'));
    });

    it('should use amount as currentValue when current_value not provided', async () => {
      const body = {
        name: 'No Current Value',
        type: 'fixed_income',
        institution: 'Bank',
        amount: 3000,
        status: 'active' as const,
      };

      const createdRecord = { ...baseInvestment, amount: 3000, currentValue: 3000 };
      (prisma.investment.create as jest.Mock).mockResolvedValue(createdRecord);

      await service.create(USER_ID, body);

      expect(prisma.investment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ currentValue: 3000 }),
        }),
      );
    });

    it('should default startDate to today when start_date not provided', async () => {
      const body = {
        name: 'No Date',
        type: 'fixed_income',
        institution: 'Bank',
        amount: 1000,
        status: 'active' as const,
      };

      (prisma.investment.create as jest.Mock).mockResolvedValue(baseInvestment);

      await service.create(USER_ID, body);

      const callArg = (prisma.investment.create as jest.Mock).mock.calls[0][0];
      expect(callArg.data.startDate).toBeInstanceOf(Date);
    });
  });

  describe('update', () => {
    it('should update and return mapped investment on success', async () => {
      const updatedRecord = { ...baseInvestment, name: 'Updated Name' };
      (prisma.investment.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(updatedRecord);

      const result = await service.update(MOCK_ID, USER_ID, { name: 'Updated Name' });

      expect(prisma.investment.updateMany).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: USER_ID },
        data: expect.objectContaining({ name: 'Updated Name' }),
      });
      expect('notFound' in result).toBe(false);
      const mapped = result as Awaited<ReturnType<InvestmentService['update']>> & { name: string };
      expect(mapped.name).toBe('Updated Name');
    });

    it('should return { notFound: true } when investment not found', async () => {
      (prisma.investment.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

      const result = await service.update(MOCK_ID, USER_ID, { name: 'X' });

      expect(result).toEqual({ notFound: true });
      expect(prisma.investment.findUnique).not.toHaveBeenCalled();
    });

    it('should convert start_date and end_date strings to Date objects', async () => {
      (prisma.investment.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(baseInvestment);

      await service.update(MOCK_ID, USER_ID, {
        start_date: '2026-01-01',
        end_date: '2027-01-01',
        current_value: 5500,
      });

      const updateCall = (prisma.investment.updateMany as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.startDate).toEqual(new Date('2026-01-01'));
      expect(updateCall.data.endDate).toEqual(new Date('2027-01-01'));
      expect(updateCall.data.currentValue).toBe(5500);
    });

    it('should map snake_case fields from findUnique result', async () => {
      const recordWithRateType = {
        ...baseInvestment,
        rateType: 'prefixed',
        endDate: new Date('2027-01-01'),
        currentValue: null,
      };

      (prisma.investment.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(recordWithRateType);

      const result = await service.update(MOCK_ID, USER_ID, { name: 'Updated' });

      expect('notFound' in result).toBe(false);
      const mapped = result as any;
      expect(mapped.rate_type).toBe('prefixed');
      expect(mapped.end_date).toEqual(new Date('2027-01-01'));
    });
  });

  describe('delete', () => {
    it('should return { ok: true } when investment deleted', async () => {
      (prisma.investment.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });

      const result = await service.delete(MOCK_ID, USER_ID);

      expect(prisma.investment.deleteMany).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: USER_ID },
      });
      expect(result).toEqual({ ok: true });
    });

    it('should return { notFound: true } when investment not found', async () => {
      (prisma.investment.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });

      const result = await service.delete(MOCK_ID, USER_ID);

      expect(result).toEqual({ notFound: true });
    });
  });

  describe('summary', () => {
    it('should return correct summary calculations', async () => {
      const mockData = [
        { amount: 1000, currentValue: 1200, type: 'fixed_income', status: 'active', institution: 'Bank A' },
        { amount: 2000, currentValue: 2500, type: 'variable_income', status: 'active', institution: 'Bank B' },
      ];
      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(prisma.investment.findMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, status: 'active' },
        select: { amount: true, currentValue: true, type: true, status: true, institution: true },
      });
      expect(result.totalInvested).toBe(3000);
      expect(result.totalCurrentValue).toBe(3700);
      expect(result.totalReturns).toBe(700);
      expect(result.returnPercentage).toBeCloseTo(23.33, 1);
      expect(result.count).toBe(2);
    });

    it('should handle empty investments list', async () => {
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.summary(USER_ID);

      expect(result.totalInvested).toBe(0);
      expect(result.totalCurrentValue).toBe(0);
      expect(result.totalReturns).toBe(0);
      expect(result.returnPercentage).toBe(0);
      expect(result.count).toBe(0);
    });

    it('should fall back to amount when currentValue is null', async () => {
      const mockData = [
        { amount: 1000, currentValue: null, type: 'fixed_income', status: 'active', institution: 'Bank' },
      ];
      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(result.totalInvested).toBe(1000);
      expect(result.totalCurrentValue).toBe(1000);
      expect(result.totalReturns).toBe(0);
      expect(result.returnPercentage).toBe(0);
    });

    it('should return returnPercentage of 0 when totalInvested is 0', async () => {
      const mockData = [
        { amount: 0, currentValue: 0, type: 'fixed_income', status: 'active', institution: 'Bank' },
      ];
      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(result.returnPercentage).toBe(0);
    });

    it('should group byType correctly across multiple investments of same type', async () => {
      const mockData = [
        { amount: 1000, currentValue: 1100, type: 'fixed_income', status: 'active', institution: 'Bank A' },
        { amount: 2000, currentValue: 2200, type: 'fixed_income', status: 'active', institution: 'Bank B' },
        { amount: 500, currentValue: 600, type: 'variable_income', status: 'active', institution: 'Broker' },
      ];
      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(result.byType.fixed_income.invested).toBe(3000);
      expect(result.byType.fixed_income.current).toBe(3300);
      expect(result.byType.variable_income.invested).toBe(500);
      expect(result.byType.variable_income.current).toBe(600);
    });

    it('should group byInstitution correctly and use "Outros" for null institution', async () => {
      const mockData = [
        { amount: 1000, currentValue: 1100, type: 'fixed_income', status: 'active', institution: 'Bank A' },
        { amount: 500, currentValue: 550, type: 'fixed_income', status: 'active', institution: null },
      ];
      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(result.byInstitution['Bank A'].invested).toBe(1000);
      expect(result.byInstitution['Outros'].invested).toBe(500);
    });

    it('should accumulate byInstitution totals for multiple investments at the same institution', async () => {
      const mockData = [
        { amount: 1000, currentValue: 1100, type: 'fixed_income', status: 'active', institution: 'Bank A' },
        { amount: 2000, currentValue: 2200, type: 'variable_income', status: 'active', institution: 'Bank A' },
      ];
      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      const result = await service.summary(USER_ID);

      expect(result.byInstitution['Bank A'].invested).toBe(3000);
      expect(result.byInstitution['Bank A'].current).toBe(3300);
    });
  });
});
