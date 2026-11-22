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

jest.mock('../../lib/prisma', () => ({
  prisma: { account: { findFirst: jest.fn() } },
}));

import { prisma } from '../../lib/prisma';
import { transactionCategorizer } from '../categorization/transaction-categorizer';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { CategoryService } from '../categories/category.service';
import { InvoiceParserService } from './invoice.parser.service';
import { InvoiceService, MAX_INVOICE_ROWS } from './invoice.service';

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

  it('teto de linhas por arquivo (IMP-07): passou do limite, recusa SEM categorizar (sem custo de IA)', async () => {
    const rows = Array.from({ length: MAX_INVOICE_ROWS + 1 }, (_, i) => ({ rawDescription: `Compra ${i}`, rawAmount: 100, date: '2026-05-01', type: 'expense' as const }));
    mockParser.parse.mockResolvedValue(rows);

    const result = await service.parseInvoice('user-1', Buffer.from('x'), 'text/csv', 'enorme.csv');

    expect(result).toEqual({ tooManyRows: true, found: MAX_INVOICE_ROWS + 1, max: MAX_INVOICE_ROWS });
    expect(mockCategoryService.findAllForCategorization).not.toHaveBeenCalled();
    expect(transactionCategorizer.categorize).not.toHaveBeenCalled();
  });

  it('exatamente no teto ainda é aceito', async () => {
    const rows = Array.from({ length: MAX_INVOICE_ROWS }, (_, i) => ({ rawDescription: `Compra ${i}`, rawAmount: 100, date: '2026-05-01', type: 'expense' as const }));
    mockParser.parse.mockResolvedValue(rows);
    mockCategoryService.findAllForCategorization.mockResolvedValue([]);
    (transactionCategorizer.categorize as jest.Mock).mockResolvedValue(
      rows.map(() => ({ categoryId: null, subCategoryId: null, categoryName: null, subCategoryName: null, confidence: 0, source: null })),
    );

    const result = await service.parseInvoice('user-1', Buffer.from('x'), 'text/csv', 'grande.csv');

    expect(result).toMatchObject({ totalFound: MAX_INVOICE_ROWS });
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

  describe('tipo da conta escolhida (IMP-03)', () => {
    const findAccount = prisma.account.findFirst as jest.Mock;

    beforeEach(() => {
      mockParser.parse.mockResolvedValue([{ rawDescription: 'Mercado', rawAmount: 5000, date: '2026-11-10', type: 'expense' as const }]);
      mockCategoryService.findAllForCategorization.mockResolvedValue([]);
      (transactionCategorizer.categorize as jest.Mock).mockResolvedValue([{ confidence: 0, source: null }]);
    });

    it('conta corrente: resolve o tipo pelo dono e manda o parser ler como extrato', async () => {
      findAccount.mockResolvedValue({ type: 'checking' });

      await service.parseInvoice('user-1', Buffer.from(''), 'text/csv', 'x.csv', { accountId: 'acc-1' });

      expect(findAccount).toHaveBeenCalledWith({ where: { id: 'acc-1', userId: 'user-1' }, select: { type: true } });
      expect(mockParser.parse).toHaveBeenCalledWith(expect.any(Buffer), 'text/csv', 'x.csv', { accountKind: 'account' });
    });

    it('cartão de crédito: convenção de fatura', async () => {
      findAccount.mockResolvedValue({ type: 'credit_card' });

      await service.parseInvoice('user-1', Buffer.from(''), 'text/csv', 'x.csv', { accountId: 'card-1' });

      expect(mockParser.parse).toHaveBeenCalledWith(expect.any(Buffer), 'text/csv', 'x.csv', { accountKind: 'card' });
    });

    it('conta de outra pessoa (ou inexistente) é recusada sem ler o arquivo', async () => {
      findAccount.mockResolvedValue(null);

      const result = await service.parseInvoice('user-1', Buffer.from(''), 'text/csv', 'x.csv', { accountId: 'acc-alheia' });

      expect(result).toEqual({ accountNotFound: true });
      expect(mockParser.parse).not.toHaveBeenCalled();
    });

    it('repassa o mês/ano de referência ao parser (ano das datas dd/mm, IMP-04)', async () => {
      await service.parseInvoice('user-1', Buffer.from(''), 'text/csv', 'x.csv', { referenceMonth: 1, referenceYear: 2026 });

      expect(mockParser.parse).toHaveBeenCalledWith(expect.any(Buffer), 'text/csv', 'x.csv', { referenceMonth: 1, referenceYear: 2026 });
    });

    it('sem conta informada não consulta o banco e mantém o comportamento atual', async () => {
      await service.parseInvoice('user-1', Buffer.from(''), 'text/csv', 'x.csv');

      expect(findAccount).not.toHaveBeenCalled();
      expect(mockParser.parse).toHaveBeenCalledWith(expect.any(Buffer), 'text/csv', 'x.csv', {});
    });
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
