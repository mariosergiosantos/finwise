import { TransactionController } from './transaction.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    importedFile: {
      create: jest.fn(),
      update: jest.fn(),
    },
  },
}));

jest.mock('./transactions.ai.service', () => ({
  TransactionAIService: jest.fn(),
}));

jest.mock('../invoices/invoice.parser.service', () => ({
  InvoiceParserService: jest.fn(),
}));

jest.mock('../../lib/file-parser', () => ({
  FileParser: {
    extractTextFromBuffer: jest.fn(),
  },
}));

jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn(),
}));

describe('TransactionController additional summary branches', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  it('should summarize transactions using the month-and-year billingDate range', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { amount: 120, type: 'expense', category: { name: 'Food' } },
      { amount: 80, type: 'expense', category: { name: 'Food' } },
      { amount: 500, type: 'income', category: null },
    ]);

    mockRequest.query = {
      month: '5',
      year: '2026',
      type: 'expense',
      category_id: '550e8400-e29b-41d4-a716-446655440010',
      sub_category_id: '550e8400-e29b-41d4-a716-446655440011',
    };

    await TransactionController.summary(mockRequest, mockReply);

    expect(prisma.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          billingDate: {
            gte: new Date(Date.UTC(2026, 4, 1)),
            lte: new Date(Date.UTC(2026, 5, 0, 23, 59, 59, 999)),
          },
          type: 'expense',
          categoryId: '550e8400-e29b-41d4-a716-446655440010',
          subCategoryId: '550e8400-e29b-41d4-a716-446655440011',
        }),
      })
    );
    expect(mockReply.send).toHaveBeenCalledWith({
      totalExpenses: 200,
      totalIncome: 500,
      balance: 300,
      categoryBreakdown: [
        { name: 'Food', total: 200 },
      ],
    });
  });
});
