import { TransactionController } from './transaction.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

jest.mock('./transaction.service', () => ({
  transactionService: {
    list: jest.fn(),
    getAnalytics: jest.fn(),
    stats: jest.fn(),
    summary: jest.fn(),
    create: jest.fn(),
    bulk: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    processUpload: jest.fn(),
  },
}));

import { transactionService } from './transaction.service';

describe('TransactionController additional summary branches', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  it('should call summary service with month+year filters', async () => {
    const mockResult = {
      totalExpenses: 200,
      totalIncome: 500,
      balance: 300,
      categoryBreakdown: [{ name: 'Food', total: 200 }],
    };
    (transactionService.summary as jest.Mock).mockResolvedValue(mockResult);
    mockRequest.query = {
      month: '5',
      year: '2026',
      type: 'expense',
      category_id: '550e8400-e29b-41d4-a716-446655440010',
      sub_category_id: '550e8400-e29b-41d4-a716-446655440011',
    };

    await TransactionController.summary(mockRequest, mockReply);

    expect(transactionService.summary).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ month: 5, year: 2026, type: 'expense' })
    );
    expect(mockReply.send).toHaveBeenCalledWith(mockResult);
  });
});
