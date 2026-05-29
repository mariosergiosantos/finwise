jest.mock('../../lib/ai-service.client', () => ({
  aiServiceClient: {
    categorize: jest.fn(),
  },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => ({
    findAll: jest.fn(),
  })),
}));

jest.mock('./invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => ({
    parse: jest.fn(),
  })),
}));

import { aiServiceClient } from '../../lib/ai-service.client';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { CategoryService } from '../categories/category.service';
import { InvoiceParserService } from './invoice.parser.service';
import { InvoiceService } from './invoice.service';

describe('InvoiceService', () => {
  let service: InvoiceService;
  let mockParser: jest.Mocked<InstanceType<typeof InvoiceParserService>>;
  let mockCategoryService: jest.Mocked<InstanceType<typeof CategoryService>>;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new InvoiceService();
    mockParser = (service as any).parserService;
    mockCategoryService = (service as any).categoryService;
  });

  it('retorna noTransactions quando parser retorna array vazio', async () => {
    mockParser.parse.mockResolvedValue([]);

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'fatura.pdf');

    expect(result).toEqual({ noTransactions: true });
    expect(aiServiceClient.categorize).not.toHaveBeenCalled();
  });

  it('retorna parseError quando parser lança exceção', async () => {
    mockParser.parse.mockRejectedValue(new Error('PDF corrompido'));

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'fatura.pdf');

    expect(result).toEqual({ parseError: true, message: 'PDF corrompido' });
  });

  it('chama aiServiceClient.categorize com userId, transações e categorias', async () => {
    const parsed = [{ rawDescription: 'Ifood', rawAmount: 5000, date: '2026-05-01', type: 'expense' as const }];
    const categories = [{ id: 'cat-1', name: 'Alimentação', parent_id: null }];
    const categorized = [{ description: 'Ifood', amount: 5000, date: '2026-05-01', type: 'expense' as const, categoryId: 'cat-1', categoryName: 'Alimentação', subCategoryId: undefined, subCategoryName: 'Restaurantes', confidence: 0.9 }];

    mockParser.parse.mockResolvedValue(parsed);
    mockCategoryService.findAll.mockResolvedValue(categories);
    (aiServiceClient.categorize as jest.Mock).mockResolvedValue(categorized);

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'fatura.pdf');

    expect(aiServiceClient.categorize).toHaveBeenCalledWith(
      'user-1',
      [{ description: 'Ifood', amount: 5000, date: '2026-05-01', type: 'expense' }],
      categories,
    );
    expect(result).toEqual({
      fileName: 'fatura.pdf',
      totalFound: 1,
      transactions: [{
        description: 'Ifood',
        amount: 50,
        date: '2026-05-01',
        type: 'expense',
        categoryId: 'cat-1',
        subCategoryId: null,
        category: 'Alimentação',
        subCategory: 'Restaurantes',
        confidence: 0.9,
        status: 'review',
        account: 'Importado',
      }],
    });
  });

  it('usa data de hoje quando result.date é undefined', async () => {
    const parsed = [{ rawDescription: 'Mercado', rawAmount: 10000, date: undefined as any, type: 'expense' as const }];
    const categories = [{ id: 'cat-1', name: 'Alimentação', parent_id: null }];
    const categorized = [{ description: 'Mercado', amount: 10000, date: undefined, type: 'expense' as const, categoryId: 'cat-1', categoryName: 'Alimentação', subCategoryId: undefined, subCategoryName: undefined, confidence: 0.8 }];

    mockParser.parse.mockResolvedValue(parsed);
    mockCategoryService.findAll.mockResolvedValue(categories);
    (aiServiceClient.categorize as jest.Mock).mockResolvedValue(categorized);

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'extrato.pdf') as any;

    expect(result.transactions[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  describe('checkAiConsent', () => {
    it('retorna true quando não há registro de consentimento', async () => {
      (getInternalUserConsent as jest.Mock).mockResolvedValue(null);
      expect(await service.checkAiConsent('user-1')).toBe(true);
    });

    it('retorna true quando aiProcessing habilitado', async () => {
      (getInternalUserConsent as jest.Mock).mockResolvedValue({ aiProcessing: true });
      expect(await service.checkAiConsent('user-1')).toBe(true);
    });

    it('retorna false quando aiProcessing desabilitado', async () => {
      (getInternalUserConsent as jest.Mock).mockResolvedValue({ aiProcessing: false });
      expect(await service.checkAiConsent('user-1')).toBe(false);
    });
  });
});
