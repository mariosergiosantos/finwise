import { FinancingController } from './financing.controller';
import { createMockSupabase, MockSupabaseClient } from '../../test/mocks/supabase.mock';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

jest.mock('../../lib/supabase', () => ({
  supabase: jest.requireActual('../../lib/supabase').supabase,
  getUserSupabase: jest.fn(),
}));

import { getUserSupabase } from '../../lib/supabase';

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_ID_2 = '550e8400-e29b-41d4-a716-446655440001';
const MOCK_ID_999 = '550e8400-e29b-41d4-a716-446655440999';

describe('FinancingController', () => {
  let mockSupabase: MockSupabaseClient;
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSupabase = createMockSupabase();
    (getUserSupabase as jest.Mock).mockReturnValue(mockSupabase);

    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('list', () => {
    it('should return paginated financings list', async () => {
      const mockData = [
        { id: MOCK_ID, name: 'Financing 1', total_amount: 10000 },
        { id: MOCK_ID_2, name: 'Financing 2', total_amount: 20000 },
      ];

      mockSupabase.response = { data: mockData, count: 2, error: null };
      mockRequest.query = { page: '1', limit: '10' };

      await FinancingController.list(mockRequest, mockReply);

      expect(mockSupabase.from).toHaveBeenCalledWith('financings');
      expect(mockSupabase.select).toHaveBeenCalledWith('*', { count: 'exact' });
      expect(mockReply.send).toHaveBeenCalledWith({
        data: mockData,
        meta: { page: 1, limit: 10, total: 2 },
      });
    });

    it('should filter by type when provided', async () => {
      mockSupabase.response = { data: [], count: 0, error: null };
      mockRequest.query = { page: '1', limit: '10', type: 'personal' };

      await FinancingController.list(mockRequest, mockReply);

      expect(mockSupabase.eq).toHaveBeenCalledWith('type', 'personal');
    });

    it('should filter by status when provided', async () => {
      mockSupabase.response = { data: [], count: 0, error: null };
      mockRequest.query = { page: '1', limit: '10', status: 'active' };

      await FinancingController.list(mockRequest, mockReply);

      expect(mockSupabase.eq).toHaveBeenCalledWith('status', 'active');
    });
  });

  describe('getById', () => {
    it('should return financing by id', async () => {
      const mockFinancing = { id: MOCK_ID, name: 'Financing 1', total_amount: 10000 };

      mockSupabase.single.mockResolvedValue({ data: mockFinancing, error: null });
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.getById(mockRequest, mockReply);

      expect(mockSupabase.eq).toHaveBeenCalledWith('id', MOCK_ID);
      expect(mockReply.send).toHaveBeenCalledWith(mockFinancing);
    });

    it('should throw error when financing not found', async () => {
      mockSupabase.single.mockResolvedValue({ data: null, error: new Error('Not found') });
      mockRequest.params = { id: MOCK_ID_999 };

      await expect(FinancingController.getById(mockRequest, mockReply)).rejects.toThrow('Not found');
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
      };

      const mockCreated = { id: MOCK_ID, ...financingData };

      mockSupabase.single.mockResolvedValue({ data: mockCreated, error: null });
      mockRequest.body = financingData;

      await FinancingController.create(mockRequest, mockReply);

      expect(mockSupabase.insert).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(mockCreated);
    });

    it('should set default values when not provided', async () => {
      const financingData = { 
        name: 'Test', 
        total_amount: 10000,
        institution: 'Test Bank',
        monthly_payment: 500,
        interest_rate: 1.0,
        installments_total: 12,
      };

      mockSupabase.single.mockResolvedValue({ data: { id: MOCK_ID, ...financingData }, error: null });
      mockRequest.body = financingData;

      await FinancingController.create(mockRequest, mockReply);

      expect(mockSupabase.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'personal',
          installments_paid: 0,
          status: 'active',
        })
      );
    });
  });

  describe('update', () => {
    it('should update financing', async () => {
      const updateData = { name: 'Updated Name' };
      const mockUpdated = { id: MOCK_ID, ...updateData };

      mockSupabase.single.mockResolvedValue({ data: mockUpdated, error: null });
      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = updateData;

      await FinancingController.update(mockRequest, mockReply);

      expect(mockSupabase.update).toHaveBeenCalledWith(expect.objectContaining(updateData));
      expect(mockReply.send).toHaveBeenCalledWith(mockUpdated);
    });
  });

  describe('delete', () => {
    it('should delete financing', async () => {
      mockSupabase.response = { error: null };

      mockRequest.params = { id: MOCK_ID };

      await FinancingController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });
  });

  describe('summary', () => {
    it('should return financings summary', async () => {
      const mockData = [
        {
          total_amount: 10000,
          outstanding_amount: 8000,
          monthly_payment: 500,
          type: 'personal',
          status: 'active',
          installments_total: 20,
          installments_paid: 4,
        },
      ];

      mockSupabase.response = { data: mockData, error: null };

      await FinancingController.summary(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalled();
      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.total_debt).toBe(800000);
      expect(result.total_monthly_payment).toBe(50000);
      expect(result.by_type).toBeDefined();
    });

    it('should handle empty financings list', async () => {
      mockSupabase.response = { data: [], error: null };

      await FinancingController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.total_debt).toBe(0);
      expect(result.count).toBe(0);
    });
  });

  describe('payInstallment', () => {
    it('should register installment payment', async () => {
      const mockFinancing = {
        id: MOCK_ID,
        installments_paid: 5,
        installments_total: 10,
        outstanding_amount: 5000,
        monthly_payment: 500,
        status: 'active',
      };

      const mockUpdated = {
        ...mockFinancing,
        installments_paid: 6,
        outstanding_amount: 4500,
      };

      mockSupabase.single.mockResolvedValueOnce({ data: mockFinancing, error: null });
      mockSupabase.single.mockResolvedValueOnce({ data: mockUpdated, error: null });
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.payInstallment(mockRequest, mockReply);

      expect(mockSupabase.update).toHaveBeenCalledWith(
        expect.objectContaining({
          installments_paid: 6,
          outstanding_amount: 4500,
        })
      );
      expect(mockReply.send).toHaveBeenCalledWith(mockUpdated);
    });

    it('should change status to paid_off when all installments are paid', async () => {
      const mockFinancing = {
        id: MOCK_ID,
        installments_paid: 9,
        installments_total: 10,
        outstanding_amount: 500,
        monthly_payment: 500,
        status: 'active',
      };

      const mockUpdated = {
        ...mockFinancing,
        installments_paid: 10,
        outstanding_amount: 0,
        status: 'paid_off',
      };

      mockSupabase.single.mockResolvedValueOnce({ data: mockFinancing, error: null });
      mockSupabase.single.mockResolvedValueOnce({ data: mockUpdated, error: null });
      mockRequest.params = { id: MOCK_ID };

      await FinancingController.payInstallment(mockRequest, mockReply);

      expect(mockSupabase.update).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'paid_off',
        })
      );
    });

    it('should return 404 when financing not found', async () => {
      mockSupabase.single.mockResolvedValueOnce({ data: null, error: null });
      mockRequest.params = { id: MOCK_ID_999 };

      await FinancingController.payInstallment(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Financing not found' });
    });
  });
});
