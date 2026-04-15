import { InvestmentController } from './investment.controller';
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

describe('InvestmentController', () => {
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
    it('should return paginated investments list', async () => {
      const mockData = [
        { id: MOCK_ID, name: 'Investment 1', amount: 1000 },
        { id: MOCK_ID_2, name: 'Investment 2', amount: 2000 },
      ];

      mockSupabase.response = { data: mockData, count: 2, error: null };

      mockRequest.query = { page: '1', limit: '10' };

      await InvestmentController.list(mockRequest, mockReply);

      expect(mockSupabase.from).toHaveBeenCalledWith('investments');
      expect(mockSupabase.select).toHaveBeenCalledWith('*', { count: 'exact' });
      expect(mockReply.send).toHaveBeenCalledWith({
        data: mockData,
        meta: { page: 1, limit: 10, total: 2 },
      });
    });

    it('should filter by type when provided', async () => {
      mockSupabase.single.mockResolvedValue({ data: [], count: 0, error: null });
      mockRequest.query = { page: '1', limit: '10', type: 'fixed_income' };

      await InvestmentController.list(mockRequest, mockReply);

      expect(mockSupabase.eq).toHaveBeenCalledWith('type', 'fixed_income');
    });

    it('should filter by status when provided', async () => {
      mockSupabase.single.mockResolvedValue({ data: [], count: 0, error: null });
      mockRequest.query = { page: '1', limit: '10', status: 'active' };

      await InvestmentController.list(mockRequest, mockReply);

      expect(mockSupabase.eq).toHaveBeenCalledWith('status', 'active');
    });

    it('should throw error when database query fails', async () => {
      mockSupabase.response = { data: null, count: 0, error: new Error('Database error') };
      mockRequest.query = { page: '1', limit: '10' };

      await expect(InvestmentController.list(mockRequest, mockReply)).rejects.toThrow('Database error');
    });
  });

  describe('getById', () => {
    it('should return investment by id', async () => {
      const mockInvestment = { id: MOCK_ID, name: 'Investment 1', amount: 1000 };

      mockSupabase.single.mockResolvedValue({ data: mockInvestment, error: null });
      mockRequest.params = { id: MOCK_ID };

      await InvestmentController.getById(mockRequest, mockReply);

      expect(mockSupabase.eq).toHaveBeenCalledWith('id', MOCK_ID);
      expect(mockReply.send).toHaveBeenCalledWith(mockInvestment);
    });

    it('should throw error when investment not found', async () => {
      mockSupabase.single.mockResolvedValue({ data: null, error: new Error('Not found') });
      mockRequest.params = { id: MOCK_ID_999 };

      await expect(InvestmentController.getById(mockRequest, mockReply)).rejects.toThrow('Not found');
    });
  });

  describe('create', () => {
    it('should create new investment', async () => {
      const investmentData = {
        name: 'New Investment',
        type: 'fixed_income',
        institution: 'Bank',
        amount: 5000,
      };

      const mockCreated = { id: MOCK_ID, ...investmentData };

      mockSupabase.single.mockResolvedValue({ data: mockCreated, error: null });
      mockRequest.body = investmentData;

      await InvestmentController.create(mockRequest, mockReply);

      expect(mockSupabase.insert).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(mockCreated);
    });

    it('should throw error when creation fails', async () => {
      mockSupabase.single.mockResolvedValue({ data: null, error: new Error('Creation failed') });
      mockRequest.body = { 
        name: 'Test',
        type: 'fixed_income',
        institution: 'Bank',
        amount: 1000,
      };

      await expect(InvestmentController.create(mockRequest, mockReply)).rejects.toThrow('Creation failed');
    });
  });

  describe('update', () => {
    it('should update investment', async () => {
      const updateData = { name: 'Updated Name' };
      const mockUpdated = { id: MOCK_ID, ...updateData };

      mockSupabase.single.mockResolvedValue({ data: mockUpdated, error: null });
      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = updateData;

      await InvestmentController.update(mockRequest, mockReply);

      expect(mockSupabase.update).toHaveBeenCalledWith(expect.objectContaining(updateData));
      expect(mockReply.send).toHaveBeenCalledWith(mockUpdated);
    });

    it('should throw error when update fails', async () => {
      mockSupabase.single.mockResolvedValue({ data: null, error: new Error('Update failed') });
      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Test' };

      await expect(InvestmentController.update(mockRequest, mockReply)).rejects.toThrow('Update failed');
    });
  });

  describe('delete', () => {
    it('should delete investment', async () => {
      mockSupabase.response = { error: null };
      mockRequest.params = { id: MOCK_ID };

      await InvestmentController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });

    it('should throw error when deletion fails', async () => {
      mockSupabase.response = { error: new Error('Delete failed') };
      mockRequest.params = { id: MOCK_ID };

      await expect(InvestmentController.delete(mockRequest, mockReply)).rejects.toThrow('Delete failed');
    });
  });

  describe('summary', () => {
    it('should return investments summary', async () => {
      const mockData = [
        { amount: 1000, current_value: 1200, type: 'fixed_income', status: 'active' },
        { amount: 2000, current_value: 2500, type: 'variable_income', status: 'active' },
      ];

      mockSupabase.response = { data: mockData, error: null };

      await InvestmentController.summary(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalled();
      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.total_invested).toBe(300000);
      expect(result.total_current_value).toBe(370000);
      expect(result.by_type).toBeDefined();
    });

    it('should handle empty investments list', async () => {
      mockSupabase.response = { data: [], error: null };

      await InvestmentController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.total_invested).toBe(0);
      expect(result.count).toBe(0);
    });
  });
});
