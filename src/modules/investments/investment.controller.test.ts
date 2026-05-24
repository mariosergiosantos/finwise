import { InvestmentController } from './investment.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { investmentService } from './investment.service';

jest.mock('./investment.service', () => ({
  investmentService: {
    list: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    summary: jest.fn(),
  },
}));

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_ID_2 = '550e8400-e29b-41d4-a716-446655440001';
const MOCK_ID_999 = '550e8400-e29b-41d4-a716-446655440999';

const baseMappedInvestment = {
  id: MOCK_ID,
  userId: 'user-1',
  name: 'Investment 1',
  type: 'fixed_income',
  institution: 'Bank',
  amount: 1000,
  currentValue: 1100,
  current_value: 1100,
  startDate: new Date(),
  start_date: new Date(),
  endDate: null,
  end_date: null,
  rate: null,
  rateType: null,
  rate_type: null,
  status: 'active',
  description: null,
};

describe('InvestmentController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('list', () => {
    it('should return paginated investments list', async () => {
      const serviceResult = {
        data: [
          { ...baseMappedInvestment, id: MOCK_ID },
          { ...baseMappedInvestment, id: MOCK_ID_2, name: 'Investment 2', amount: 2000, type: 'variable_income' },
        ],
        meta: { page: 1, limit: 10, total: 2 },
      };

      (investmentService.list as jest.Mock).mockResolvedValue(serviceResult);
      mockRequest.query = { page: '1', limit: '10' };

      await InvestmentController.list(mockRequest, mockReply);

      expect(investmentService.list).toHaveBeenCalledWith('user-1', {
        page: 1,
        limit: 10,
        type: undefined,
        status: undefined,
      });
      expect(mockReply.send).toHaveBeenCalledWith(serviceResult);
    });

    it('should pass type filter to service', async () => {
      (investmentService.list as jest.Mock).mockResolvedValue({ data: [], meta: { page: 1, limit: 10, total: 0 } });
      mockRequest.query = { page: '1', limit: '10', type: 'fixed_income' };

      await InvestmentController.list(mockRequest, mockReply);

      expect(investmentService.list).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ type: 'fixed_income' }),
      );
    });

    it('should pass status filter to service', async () => {
      (investmentService.list as jest.Mock).mockResolvedValue({ data: [], meta: { page: 1, limit: 10, total: 0 } });
      mockRequest.query = { page: '1', limit: '10', status: 'active' };

      await InvestmentController.list(mockRequest, mockReply);

      expect(investmentService.list).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ status: 'active' }),
      );
    });
  });

  describe('getById', () => {
    it('should return investment by id', async () => {
      (investmentService.getById as jest.Mock).mockResolvedValue(baseMappedInvestment);
      mockRequest.params = { id: MOCK_ID };

      await InvestmentController.getById(mockRequest, mockReply);

      expect(investmentService.getById).toHaveBeenCalledWith(MOCK_ID, 'user-1');
      expect(mockReply.send).toHaveBeenCalledWith(baseMappedInvestment);
    });

    it('should return 404 when investment not found', async () => {
      (investmentService.getById as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_ID_999 };

      await InvestmentController.getById(mockRequest, mockReply);

      expect(investmentService.getById).toHaveBeenCalledWith(MOCK_ID_999, 'user-1');
      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Investment not found' });
    });
  });

  describe('create', () => {
    it('should create new investment and return 201', async () => {
      const investmentData = {
        name: 'New Investment',
        type: 'fixed_income',
        institution: 'Bank',
        amount: 5000,
        start_date: '2026-01-01',
        end_date: '2027-01-01',
        current_value: 5200,
      };

      const createdResult = { ...baseMappedInvestment, amount: 5000, currentValue: 5200, current_value: 5200 };
      (investmentService.create as jest.Mock).mockResolvedValue(createdResult);
      mockRequest.body = investmentData;

      await InvestmentController.create(mockRequest, mockReply);

      expect(investmentService.create).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ name: 'New Investment', amount: 5000 }),
      );
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(createdResult);
    });

    it('should create investment using amount as currentValue when current_value not provided', async () => {
      const investmentData = {
        name: 'No Current Value',
        type: 'fixed_income',
        institution: 'Bank',
        amount: 3000,
      };

      const createdResult = { ...baseMappedInvestment, amount: 3000, currentValue: 3000, current_value: 3000 };
      (investmentService.create as jest.Mock).mockResolvedValue(createdResult);
      mockRequest.body = investmentData;

      await InvestmentController.create(mockRequest, mockReply);

      expect(investmentService.create).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ amount: 3000 }),
      );
      expect(mockReply.status).toHaveBeenCalledWith(201);
    });
  });

  describe('update', () => {
    it('should update investment and send result', async () => {
      const updatedResult = { ...baseMappedInvestment, name: 'Updated Name' };
      (investmentService.update as jest.Mock).mockResolvedValue(updatedResult);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated Name' };

      await InvestmentController.update(mockRequest, mockReply);

      expect(investmentService.update).toHaveBeenCalledWith(
        MOCK_ID,
        'user-1',
        expect.objectContaining({ name: 'Updated Name' }),
      );
      expect(mockReply.send).toHaveBeenCalledWith(updatedResult);
    });

    it('should return 404 when updating non-existent investment', async () => {
      (investmentService.update as jest.Mock).mockResolvedValue({ notFound: true });

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated Name' };

      await InvestmentController.update(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Investment not found' });
    });

    it('should pass start_date, end_date and current_value to service', async () => {
      const updatedResult = { ...baseMappedInvestment, rate_type: 'prefixed', end_date: new Date('2027-01-01') };
      (investmentService.update as jest.Mock).mockResolvedValue(updatedResult);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated', start_date: '2026-01-01', end_date: '2027-01-01', current_value: 5500 };

      await InvestmentController.update(mockRequest, mockReply);

      expect(investmentService.update).toHaveBeenCalledWith(
        MOCK_ID,
        'user-1',
        expect.objectContaining({
          start_date: '2026-01-01',
          end_date: '2027-01-01',
          current_value: 5500,
        }),
      );
    });

    it('should send mapped result including end_date and rate_type', async () => {
      const updatedResult = {
        ...baseMappedInvestment,
        rate_type: 'prefixed',
        end_date: new Date('2027-01-01'),
        amount: 5000,
      };
      (investmentService.update as jest.Mock).mockResolvedValue(updatedResult);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated' };

      await InvestmentController.update(mockRequest, mockReply);

      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sent.end_date).toBeDefined();
      expect(sent.rate_type).toBe('prefixed');
      expect(sent.amount).toBe(5000);
    });
  });

  describe('delete', () => {
    it('should delete investment and return 204', async () => {
      (investmentService.delete as jest.Mock).mockResolvedValue({ ok: true });
      mockRequest.params = { id: MOCK_ID };

      await InvestmentController.delete(mockRequest, mockReply);

      expect(investmentService.delete).toHaveBeenCalledWith(MOCK_ID, 'user-1');
      expect(mockReply.status).toHaveBeenCalledWith(204);
    });

    it('should return 404 when deleting non-existent investment', async () => {
      (investmentService.delete as jest.Mock).mockResolvedValue({ notFound: true });
      mockRequest.params = { id: MOCK_ID };

      await InvestmentController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Investment not found' });
    });
  });

  describe('summary', () => {
    it('should return investments summary from service', async () => {
      const summaryResult = {
        totalInvested: 3000,
        totalCurrentValue: 3700,
        totalReturns: 700,
        returnPercentage: 23.33,
        byType: { fixed_income: { invested: 1000, current: 1200 }, variable_income: { invested: 2000, current: 2500 } },
        byInstitution: {},
        count: 2,
      };

      (investmentService.summary as jest.Mock).mockResolvedValue(summaryResult);

      await InvestmentController.summary(mockRequest, mockReply);

      expect(investmentService.summary).toHaveBeenCalledWith('user-1');
      expect(mockReply.send).toHaveBeenCalledWith(summaryResult);
      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.totalInvested).toBe(3000);
      expect(result.totalCurrentValue).toBe(3700);
      expect(result.byType).toBeDefined();
    });

    it('should handle empty investments list from service', async () => {
      const summaryResult = {
        totalInvested: 0,
        totalCurrentValue: 0,
        totalReturns: 0,
        returnPercentage: 0,
        byType: {},
        byInstitution: {},
        count: 0,
      };

      (investmentService.summary as jest.Mock).mockResolvedValue(summaryResult);

      await InvestmentController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.totalInvested).toBe(0);
      expect(result.count).toBe(0);
    });
  });
});
