import { FinancingController } from './financing.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { financingService } from './financing.service';

jest.mock('./financing.service', () => ({
  financingService: {
    list: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    summary: jest.fn(),
    payInstallment: jest.fn(),
  },
}));

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_ID_2 = '550e8400-e29b-41d4-a716-446655440001';
const MOCK_ID_999 = '550e8400-e29b-41d4-a716-446655440999';

const baseMappedFinancing = {
  id: MOCK_ID,
  userId: 'user-1',
  name: 'Financing 1',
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
  start_date: new Date('2026-01-01'),
  end_date: new Date('2027-01-01'),
  total_amount: 10000,
  outstanding_amount: 8000,
  monthly_payment: 500,
  interest_rate: 3.5,
  installments_total: 12,
  installments_paid: 2,
};

describe('FinancingController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('list', () => {
    it('should return paginated financings list from service', async () => {
      const serviceResult = {
        data: [
          { ...baseMappedFinancing, id: MOCK_ID },
          { ...baseMappedFinancing, id: MOCK_ID_2, name: 'Financing 2', total_amount: 20000 },
        ],
        meta: { page: 1, limit: 10, total: 2 },
      };

      (financingService.list as jest.Mock).mockResolvedValue(serviceResult);
      mockRequest.query = { page: '1', limit: '10' };

      await FinancingController.list(mockRequest, mockReply);

      expect(financingService.list).toHaveBeenCalledWith('user-1', {
        page: 1,
        limit: 10,
        type: undefined,
        status: undefined,
      });
      expect(mockReply.send).toHaveBeenCalledWith(serviceResult);
    });

    it('should pass type filter to service', async () => {
      (financingService.list as jest.Mock).mockResolvedValue({ data: [], meta: { page: 1, limit: 10, total: 0 } });
      mockRequest.query = { page: '1', limit: '10', type: 'personal' };

      await FinancingController.list(mockRequest, mockReply);

      expect(financingService.list).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ type: 'personal' }),
      );
    });

    it('should pass status filter to service', async () => {
      (financingService.list as jest.Mock).mockResolvedValue({ data: [], meta: { page: 1, limit: 10, total: 0 } });
      mockRequest.query = { page: '1', limit: '10', status: 'active' };

      await FinancingController.list(mockRequest, mockReply);

      expect(financingService.list).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ status: 'active' }),
      );
    });
  });

  describe('getById', () => {
    it('should return financing by id from service', async () => {
      (financingService.getById as jest.Mock).mockResolvedValue(baseMappedFinancing);
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.getById(mockRequest, mockReply);

      expect(financingService.getById).toHaveBeenCalledWith(MOCK_ID, 'user-1');
      expect(mockReply.send).toHaveBeenCalledWith(baseMappedFinancing);
    });

    it('should return 404 when financing not found', async () => {
      (financingService.getById as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_ID_999 };

      await FinancingController.getById(mockRequest, mockReply);

      expect(financingService.getById).toHaveBeenCalledWith(MOCK_ID_999, 'user-1');
      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Financing not found' });
    });
  });

  describe('create', () => {
    it('should create new financing and return 201', async () => {
      const financingData = {
        name: 'New Financing',
        type: 'personal',
        institution: 'Bank',
        total_amount: 50000,
        monthly_payment: 1000,
        interest_rate: 5.5,
        installments_total: 24,
        start_date: '2026-01-01',
        end_date: '2028-01-01',
      };

      const createdResult = { ...baseMappedFinancing, total_amount: 50000, monthly_payment: 1000 };
      (financingService.create as jest.Mock).mockResolvedValue(createdResult);
      mockRequest.body = financingData;

      await FinancingController.create(mockRequest, mockReply);

      expect(financingService.create).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ name: 'New Financing', total_amount: 50000 }),
      );
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(createdResult);
    });

    it('should pass outstanding_amount from body to service when provided', async () => {
      const financingData = {
        name: 'Custom Outstanding',
        type: 'personal',
        institution: 'Bank',
        total_amount: 20000,
        outstanding_amount: 15000,
        monthly_payment: 1000,
        interest_rate: 2.5,
        installments_total: 15,
        installments_paid: 5,
        start_date: '2026-01-01',
        end_date: '2027-03-01',
      };

      const createdResult = { ...baseMappedFinancing, outstanding_amount: 15000 };
      (financingService.create as jest.Mock).mockResolvedValue(createdResult);
      mockRequest.body = financingData;

      await FinancingController.create(mockRequest, mockReply);

      expect(financingService.create).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ outstanding_amount: 15000, installments_paid: 5 }),
      );
    });
  });

  describe('update', () => {
    it('should update financing and send result', async () => {
      const updatedResult = { ...baseMappedFinancing, name: 'Updated Name' };
      (financingService.update as jest.Mock).mockResolvedValue(updatedResult);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated Name' };

      await FinancingController.update(mockRequest, mockReply);

      expect(financingService.update).toHaveBeenCalledWith(
        MOCK_ID,
        'user-1',
        expect.objectContaining({ name: 'Updated Name' }),
      );
      expect(mockReply.send).toHaveBeenCalledWith(updatedResult);
    });

    it('should return 404 when updating non-existent financing', async () => {
      (financingService.update as jest.Mock).mockResolvedValue({ notFound: true });

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated Name' };

      await FinancingController.update(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Financing not found' });
    });

    it('should pass start_date, end_date and outstanding_amount to service', async () => {
      const updatedResult = { ...baseMappedFinancing, outstanding_amount: 8000 };
      (financingService.update as jest.Mock).mockResolvedValue(updatedResult);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated', start_date: '2026-01-01', end_date: '2028-01-01', outstanding_amount: 8000 };

      await FinancingController.update(mockRequest, mockReply);

      expect(financingService.update).toHaveBeenCalledWith(
        MOCK_ID,
        'user-1',
        expect.objectContaining({
          start_date: '2026-01-01',
          end_date: '2028-01-01',
          outstanding_amount: 8000,
        }),
      );
    });
  });

  describe('delete', () => {
    it('should delete financing and return 204', async () => {
      (financingService.delete as jest.Mock).mockResolvedValue({ ok: true });
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.delete(mockRequest, mockReply);

      expect(financingService.delete).toHaveBeenCalledWith(MOCK_ID, 'user-1');
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });

    it('should return 404 when deleting non-existent financing', async () => {
      (financingService.delete as jest.Mock).mockResolvedValue({ notFound: true });
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Financing not found' });
    });
  });

  describe('summary', () => {
    it('should return financings summary from service', async () => {
      const summaryResult = {
        totalDebt: 8000,
        totalMonthlyPayment: 500,
        totalOriginalAmount: 10000,
        totalPaid: 2000,
        totalInstallmentsRemaining: 10,
        byType: { personal: { total: 10000, outstanding: 8000, monthly: 500 } },
        count: 1,
      };

      (financingService.summary as jest.Mock).mockResolvedValue(summaryResult);

      await FinancingController.summary(mockRequest, mockReply);

      expect(financingService.summary).toHaveBeenCalledWith('user-1');
      expect(mockReply.send).toHaveBeenCalledWith(summaryResult);
    });

    it('should handle empty financings summary from service', async () => {
      const summaryResult = {
        totalDebt: 0,
        totalMonthlyPayment: 0,
        totalOriginalAmount: 0,
        totalPaid: 0,
        totalInstallmentsRemaining: 0,
        byType: {},
        count: 0,
      };

      (financingService.summary as jest.Mock).mockResolvedValue(summaryResult);

      await FinancingController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.totalDebt).toBe(0);
      expect(result.count).toBe(0);
    });
  });

  describe('payInstallment', () => {
    it('should register installment payment and return updated financing', async () => {
      const updatedResult = {
        ...baseMappedFinancing,
        installments_paid: 6,
        outstanding_amount: 4500,
        interest_rate: 3.5,
      };

      (financingService.payInstallment as jest.Mock).mockResolvedValue(updatedResult);
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.payInstallment(mockRequest, mockReply);

      expect(financingService.payInstallment).toHaveBeenCalledWith(MOCK_ID, 'user-1');
      expect(mockReply.send).toHaveBeenCalledWith(updatedResult);
    });

    it('should set status to paid_off when last installment is paid', async () => {
      const updatedResult = {
        ...baseMappedFinancing,
        installments_paid: 12,
        outstanding_amount: 0,
        status: 'paid_off',
        interest_rate: null,
      };

      (financingService.payInstallment as jest.Mock).mockResolvedValue(updatedResult);
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.payInstallment(mockRequest, mockReply);

      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sent.status).toBe('paid_off');
      expect(sent.outstanding_amount).toBe(0);
    });

    it('should return 404 when financing not found', async () => {
      (financingService.payInstallment as jest.Mock).mockResolvedValue({ notFound: true });
      mockRequest.params = { id: MOCK_ID_999 };

      await FinancingController.payInstallment(mockRequest, mockReply);

      expect(financingService.payInstallment).toHaveBeenCalledWith(MOCK_ID_999, 'user-1');
      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Financing not found' });
    });
  });
});
