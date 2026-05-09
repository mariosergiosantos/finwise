import { FinancingController } from './financing.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    financing: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_ID_2 = '550e8400-e29b-41d4-a716-446655440001';
const MOCK_ID_999 = '550e8400-e29b-41d4-a716-446655440999';

describe('FinancingController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('list', () => {
    it('should return paginated financings list', async () => {
      const mockData = [
        { id: MOCK_ID, name: 'Financing 1', totalAmount: 10000 },
        { id: MOCK_ID_2, name: 'Financing 2', totalAmount: 20000 },
      ];

      (prisma.financing.findMany as jest.Mock).mockResolvedValue(mockData);
      (prisma.financing.count as jest.Mock).mockResolvedValue(2);
      mockRequest.query = { page: '1', limit: '10' };

      await FinancingController.list(mockRequest, mockReply);

      expect(prisma.financing.findMany).toHaveBeenCalled();
      expect(prisma.financing.count).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith({
        data: expect.any(Array),
        meta: { page: 1, limit: 10, total: 2 },
      });
    });

    it('should filter by type when provided', async () => {
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.financing.count as jest.Mock).mockResolvedValue(0);
      mockRequest.query = { page: '1', limit: '10', type: 'personal' };

      await FinancingController.list(mockRequest, mockReply);

      expect(prisma.financing.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ type: 'personal' })
        })
      );
    });

    it('should filter by status when provided', async () => {
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.financing.count as jest.Mock).mockResolvedValue(0);
      mockRequest.query = { page: '1', limit: '10', status: 'active' };

      await FinancingController.list(mockRequest, mockReply);

      expect(prisma.financing.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: 'active' })
        })
      );
    });
  });

  describe('list', () => {
    it('should map interestRate to null when absent', async () => {
      const mockData = [{ id: MOCK_ID, name: 'F1', totalAmount: 10000, outstandingAmount: 8000, monthlyPayment: 500, interestRate: null, installmentsTotal: 12, installmentsPaid: 2, startDate: new Date(), endDate: null, type: 'personal', status: 'active' }];
      (prisma.financing.findMany as jest.Mock).mockResolvedValue(mockData);
      (prisma.financing.count as jest.Mock).mockResolvedValue(1);
      mockRequest.query = { page: '1', limit: '10' };

      await FinancingController.list(mockRequest, mockReply);

      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sent.data[0].interest_rate).toBeNull();
    });

    it('should map interestRate when present', async () => {
      const mockData = [{ id: MOCK_ID, name: 'F1', totalAmount: 10000, outstandingAmount: 8000, monthlyPayment: 500, interestRate: 5.5, installmentsTotal: 12, installmentsPaid: 2, startDate: new Date(), endDate: new Date(), type: 'personal', status: 'active' }];
      (prisma.financing.findMany as jest.Mock).mockResolvedValue(mockData);
      (prisma.financing.count as jest.Mock).mockResolvedValue(1);
      mockRequest.query = { page: '1', limit: '10' };

      await FinancingController.list(mockRequest, mockReply);

      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sent.data[0].interest_rate).toBe(5.5);
    });
  });

  describe('getById', () => {
    it('should return financing by id', async () => {
      const mockFinancing = { id: MOCK_ID, name: 'Financing 1', totalAmount: 10000, outstandingAmount: 8000, monthlyPayment: 500, interestRate: 3.5, installmentsTotal: 12, installmentsPaid: 2, startDate: new Date(), endDate: new Date() };

      (prisma.financing.findUnique as jest.Mock).mockResolvedValue(mockFinancing);
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.getById(mockRequest, mockReply);

      expect(prisma.financing.findUnique).toHaveBeenCalledWith({ where: { id: MOCK_ID, userId: 'user-1' } });
      expect(mockReply.send).toHaveBeenCalledWith(expect.any(Object));
    });

    it('should return financing with null interestRate', async () => {
      const mockFinancing = { id: MOCK_ID, name: 'F1', totalAmount: 10000, outstandingAmount: 8000, monthlyPayment: 500, interestRate: null, installmentsTotal: 12, installmentsPaid: 2, startDate: new Date(), endDate: null };
      (prisma.financing.findUnique as jest.Mock).mockResolvedValue(mockFinancing);
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.getById(mockRequest, mockReply);

      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sent.interest_rate).toBeNull();
    });

    it('should return 404 when financing not found', async () => {
      (prisma.financing.findUnique as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_ID_999 };

      await FinancingController.getById(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Financing not found' });
    });
  });

  describe('create', () => {
    it('should create new financing', async () => {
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

      const mockCreated = { id: MOCK_ID, ...financingData };

      (prisma.financing.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = financingData;

      await FinancingController.create(mockRequest, mockReply);

      expect(prisma.financing.create).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(expect.any(Object));
    });
  });

  describe('update', () => {
    it('should update financing', async () => {
      const updateData = { name: 'Updated Name' };
      const mockUpdated = { id: MOCK_ID, ...updateData };

      (prisma.financing.findUnique as jest.Mock).mockResolvedValue({ id: MOCK_ID });
      (prisma.financing.update as jest.Mock).mockResolvedValue(mockUpdated);
      
      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = updateData;

      await FinancingController.update(mockRequest, mockReply);

      expect(prisma.financing.update).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith(expect.any(Object));
    });

    it('should return 404 when updating non-existent financing', async () => {
      (prisma.financing.findUnique as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated Name' };

      await FinancingController.update(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
    });
  });

  describe('delete', () => {
    it('should delete financing', async () => {
      (prisma.financing.findUnique as jest.Mock).mockResolvedValue({ id: MOCK_ID });
      (prisma.financing.delete as jest.Mock).mockResolvedValue({ id: MOCK_ID });

      mockRequest.params = { id: MOCK_ID };

      await FinancingController.delete(mockRequest, mockReply);

      expect(prisma.financing.delete).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });

    it('should return 404 when deleting non-existent financing', async () => {
      (prisma.financing.findUnique as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
    });
  });

  describe('summary', () => {
    it('should return financings summary', async () => {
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
      ];

      (prisma.financing.findMany as jest.Mock).mockResolvedValue(mockData);

      await FinancingController.summary(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalled();
      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.totalDebt).toBe(8000);
      expect(result.totalMonthlyPayment).toBe(500);
      expect(result.byType).toBeDefined();
    });

    it('should handle empty financings list', async () => {
      (prisma.financing.findMany as jest.Mock).mockResolvedValue([]);

      await FinancingController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.totalDebt).toBe(0);
      expect(result.count).toBe(0);
    });
  });

  describe('payInstallment', () => {
    it('should register installment payment', async () => {
      const mockFinancing = {
        id: MOCK_ID,
        installmentsPaid: 5,
        installmentsTotal: 10,
        outstandingAmount: 5000,
        monthlyPayment: 500,
        status: 'active',
      };

      const mockUpdated = {
        ...mockFinancing,
        installmentsPaid: 6,
        outstandingAmount: 4500,
      };

      (prisma.financing.findUnique as jest.Mock).mockResolvedValue(mockFinancing);
      (prisma.financing.update as jest.Mock).mockResolvedValue(mockUpdated);
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.payInstallment(mockRequest, mockReply);

      expect(prisma.financing.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            installmentsPaid: 6,
            outstandingAmount: 4500,
          })
        })
      );
      expect(mockReply.send).toHaveBeenCalledWith(expect.any(Object));
    });

    it('should return 404 when financing not found', async () => {
      (prisma.financing.findUnique as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_ID_999 };

      await FinancingController.payInstallment(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Financing not found' });
    });
  });
});
