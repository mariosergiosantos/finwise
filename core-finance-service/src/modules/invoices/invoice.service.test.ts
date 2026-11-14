jest.mock('../categorization/transaction-categorizer', () => ({
  transactionCategorizer: { categorize: jest.fn() },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserConsent: jest.fn(),
}));

jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => ({
    findAllForCategorization: jest.fn(),
  })),
}));

jest.mock('./invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => ({
    parse: jest.fn(),
  })),
}));

import { transactionCategorizer } from '../categorization/transaction-categorizer';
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
    expect(transactionCategorizer.categorize).not.toHaveBeenCalled();
  });

  it('retorna parseError quando parser lança exceção', async () => {
    mockParser.parse.mockRejectedValue(new Error('PDF corrompido'));

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'fatura.pdf');

    expect(result).toEqual({ parseError: true, message: 'PDF corrompido' });
  });

  it('categoriza pelo categorizador e devolve sugestao com origem e confianca', async () => {
    const parsed = [{ rawDescription: 'Ifood', rawAmount: 5000, date: '2026-05-01', type: 'expense' as const }];
    const categories = [{ id: 'cat-1', name: 'Alimentação', parent_id: null, transaction_type: 'expense' as const }];
    const outputs = [{ categoryId: 'cat-1', categoryName: 'Alimentação', subCategoryId: undefined, subCategoryName: 'Restaurantes', confidence: 0.9, source: 'ai' as const }];

    mockParser.parse.mockResolvedValue(parsed);
    mockCategoryService.findAllForCategorization.mockResolvedValue(categories);
    (transactionCategorizer.categorize as jest.Mock).mockResolvedValue(outputs);

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'fatura.pdf');

    expect(transactionCategorizer.categorize).toHaveBeenCalledWith(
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
        categorySource: 'ai',
        status: 'review',
      }],
    });
  });

  it('regra do usuario chega como sugestao com origem rule', async () => {
    mockParser.parse.mockResolvedValue([{ rawDescription: 'Padaria', rawAmount: 800, date: '2026-05-02', type: 'expense' as const }]);
    mockCategoryService.findAllForCategorization.mockResolvedValue([]);
    (transactionCategorizer.categorize as jest.Mock).mockResolvedValue([
      { categoryId: 'c', subCategoryId: 's', categoryName: 'Alimentação', subCategoryName: 'Café/Padaria', confidence: 1, source: 'rule' },
    ]);

    const result = await service.parseInvoice('user-1', Buffer.from(''), 'application/pdf', 'f.pdf') as any;

    expect(result.transactions[0]).toMatchObject({ categorySource: 'rule', confidence: 1, subCategoryId: 's' });
  });

  it('usa data de hoje quando result.date é undefined', async () => {
    const parsed = [{ rawDescription: 'Mercado', rawAmount: 10000, date: undefined as any, type: 'expense' as const }];
    const categories = [{ id: 'cat-1', name: 'Alimentação', parent_id: null, transaction_type: null }];
    const outputs = [{ categoryId: 'cat-1', categoryName: 'Alimentação', confidence: 0.8, source: 'ai' as const }];

    mockParser.parse.mockResolvedValue(parsed);
    mockCategoryService.findAllForCategorization.mockResolvedValue(categories);
    (transactionCategorizer.categorize as jest.Mock).mockResolvedValue(outputs);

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
