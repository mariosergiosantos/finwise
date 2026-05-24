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

      const mockCreated = {
        id: MOCK_ID, name: 'New Financing', type: 'personal', institution: 'Bank',
        totalAmount: 50000, outstandingAmount: 50000, monthlyPayment: 1000, interestRate: 5.5,
        installmentsTotal: 24, installmentsPaid: 0, startDate: new Date('2026-01-01'),
        endDate: new Date('2028-01-01'), status: 'active', description: null
      };

      (prisma.financing.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = financingData;

      await FinancingController.create(mockRequest, mockReply);

      expect(prisma.financing.create).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(expect.any(Object));
    });

    it('should create financing with null interestRate (interestRate=0) in response', async () => {
      const financingData = {
        name: 'Zero Rate',
        type: 'personal',
        institution: 'Bank',
        total_amount: 10000,
        monthly_payment: 500,
        interest_rate: 0,
        installments_total: 12,
        start_date: '2026-01-01',
        end_date: '2027-01-01',
      };

      const mockCreated = {
        id: MOCK_ID, name: 'Zero Rate', type: 'personal', institution: 'Bank',
        totalAmount: 10000, outstandingAmount: 10000, monthlyPayment: 500, interestRate: null,
        installmentsTotal: 12, installmentsPaid: 0, startDate: new Date('2026-01-01'),
        endDate: new Date('2027-01-01'), status: 'active', description: null
      };

      (prisma.financing.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = financingData;

      await FinancingController.create(mockRequest, mockReply);

      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      // interestRate is null in DB, so should map to null
      expect(sent.interest_rate).toBeNull();
    });

    it('should use outstanding_amount from body when provided', async () => {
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

      const mockCreated = {
        id: MOCK_ID, name: 'Custom Outstanding', type: 'personal', institution: 'Bank',
        totalAmount: 20000, outstandingAmount: 15000, monthlyPayment: 1000, interestRate: 2.5,
        installmentsTotal: 15, installmentsPaid: 5, startDate: new Date('2026-01-01'),
        endDate: new Date('2027-03-01'), status: 'active', description: null
      };

      (prisma.financing.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = financingData;

      await FinancingController.create(mockRequest, mockReply);

      expect(prisma.financing.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ outstandingAmount: 15000, installmentsPaid: 5 })
        })
      );
    });
  });

  describe('update', () => {
    it('should update financing', async () => {
      const updateData = { name: 'Updated Name' };
      const mockUpdated = {
        id: MOCK_ID, name: 'Updated Name', type: 'personal', institution: 'Bank',
        totalAmount: 10000, outstandingAmount: 8000, monthlyPayment: 500, interestRate: 3.5,
        installmentsTotal: 12, installmentsPaid: 2, startDate: new Date(), endDate: new Date(),
        status: 'active', description: null
      };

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

    it('should update financing with null interestRate', async () => {
      const mockUpdated = {
        id: MOCK_ID, name: 'Updated', type: 'personal', institution: 'Bank',
        totalAmount: 10000, outstandingAmount: 8000, monthlyPayment: 500, interestRate: null,
        installmentsTotal: 12, installmentsPaid: 2, startDate: new Date(), endDate: null,
        status: 'active', description: null
      };

      (prisma.financing.findUnique as jest.Mock).mockResolvedValue({ id: MOCK_ID });
      (prisma.financing.update as jest.Mock).mockResolvedValue(mockUpdated);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated' };

      await FinancingController.update(mockRequest, mockReply);

      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sent.interest_rate).toBeNull();
      expect(sent.end_date).toBeNull();
    });

    it('should pass start_date and end_date when provided in body', async () => {
      const mockUpdated = {
        id: MOCK_ID, name: 'Updated', type: 'personal', institution: 'Bank',
        totalAmount: 10000, outstandingAmount: 8000, monthlyPayment: 500, interestRate: 5.0,
        installmentsTotal: 12, installmentsPaid: 2, startDate: new Date('2026-01-01'),
        endDate: new Date('2028-01-01'), status: 'active', description: null
      };

      (prisma.financing.findUnique as jest.Mock).mockResolvedValue({ id: MOCK_ID });
      (prisma.financing.update as jest.Mock).mockResolvedValue(mockUpdated);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated', start_date: '2026-01-01', end_date: '2028-01-01', outstanding_amount: 8000 };

      await FinancingController.update(mockRequest, mockReply);

      const updateCall = (prisma.financing.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.startDate).toBeDefined();
      expect(updateCall.data.endDate).toBeDefined();
      expect(updateCall.data.outstandingAmount).toBe(8000);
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

    it('should handle null outstandingAmount/monthlyPayment/totalAmount with || 0 fallback', async () => {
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

      await FinancingController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      // null values fall back to 0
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

      await FinancingController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.byType.personal.total).toBe(3000);
      expect(result.byType.personal.outstanding).toBe(2300);
      expect(result.byType.vehicle.total).toBe(500);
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
        id: MOCK_ID, installmentsPaid: 6, installmentsTotal: 10,
        outstandingAmount: 4500, monthlyPayment: 500, totalAmount: 10000,
        interestRate: 3.5, startDate: new Date(), endDate: null,
        status: 'active', name: 'Test', type: 'personal', institution: 'Bank', description: null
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
      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sent.interest_rate).toBe(3.5); // covers the truthy branch of interest_rate ternary
    });

    it('should set status to paid_off when last installment is paid', async () => {
      const mockFinancing = {
        id: MOCK_ID,
        installmentsPaid: 11,
        installmentsTotal: 12,
        outstandingAmount: 500,
        monthlyPayment: 500,
        status: 'active',
      };

      const mockUpdated = {
        id: MOCK_ID, installmentsPaid: 12, installmentsTotal: 12,
        outstandingAmount: 0, monthlyPayment: 500, totalAmount: 6000,
        interestRate: null, startDate: new Date(), endDate: null,
        status: 'paid_off', name: 'Finished', type: 'personal', institution: 'Bank', description: null
      };

      (prisma.financing.findUnique as jest.Mock).mockResolvedValue(mockFinancing);
      (prisma.financing.update as jest.Mock).mockResolvedValue(mockUpdated);
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.payInstallment(mockRequest, mockReply);

      const updateCall = (prisma.financing.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.status).toBe('paid_off');
      expect(updateCall.data.outstandingAmount).toBe(0);
    });

    it('should not let outstandingAmount go below 0', async () => {
      const mockFinancing = {
        id: MOCK_ID,
        installmentsPaid: 9,
        installmentsTotal: 10,
        outstandingAmount: 100,
        monthlyPayment: 500,  // payment > outstanding
        status: 'active',
      };

      const mockUpdated = {
        id: MOCK_ID, installmentsPaid: 10, installmentsTotal: 10,
        outstandingAmount: 0, monthlyPayment: 500, totalAmount: 5000,
        interestRate: null, startDate: new Date(), endDate: null,
        status: 'paid_off', name: 'Overpaid', type: 'personal', institution: 'Bank', description: null
      };

      (prisma.financing.findUnique as jest.Mock).mockResolvedValue(mockFinancing);
      (prisma.financing.update as jest.Mock).mockResolvedValue(mockUpdated);
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.payInstallment(mockRequest, mockReply);

      const updateCall = (prisma.financing.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.outstandingAmount).toBe(0);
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
