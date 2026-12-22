const mockFindFirst = jest.fn();

jest.mock('./prisma', () => ({
  prisma: { account: { findFirst: (...args: unknown[]) => mockFindFirst(...args) } },
}));

import { cardInvoiceBillingDate } from './card-billing';

const card = (overrides: Record<string, unknown> = {}) => ({
  type: 'credit_card',
  source: 'manual',
  closingDay: 10,
  dueDay: 17,
  ...overrides,
});

describe('cardInvoiceBillingDate', () => {
  beforeEach(() => mockFindFirst.mockReset());

  it('compra depois do fechamento cai na fatura do mês seguinte', async () => {
    mockFindFirst.mockResolvedValue(card());

    expect(await cardInvoiceBillingDate('u1', { accountId: 'acc-1', transactionDate: '2026-11-29' })).toBe('2026-12-17');
  });

  it('compra até o dia do fechamento (inclusive) fica na fatura do mês', async () => {
    mockFindFirst.mockResolvedValue(card());

    expect(await cardInvoiceBillingDate('u1', { accountId: 'acc-1', transactionDate: '2026-11-10' })).toBe('2026-11-17');
  });

  it('conta que não é cartão manual devolve undefined (conectado usa a fatura do banco)', async () => {
    mockFindFirst.mockResolvedValue(card({ source: 'open_finance' }));
    expect(await cardInvoiceBillingDate('u1', { accountId: 'acc-1', transactionDate: '2026-11-29' })).toBeUndefined();

    mockFindFirst.mockResolvedValue(card({ type: 'checking' }));
    expect(await cardInvoiceBillingDate('u1', { accountId: 'acc-1', transactionDate: '2026-11-29' })).toBeUndefined();
  });

  it('cartão sem ciclo configurado devolve undefined', async () => {
    mockFindFirst.mockResolvedValue(card({ dueDay: null }));

    expect(await cardInvoiceBillingDate('u1', { accountId: 'acc-1', transactionDate: '2026-11-29' })).toBeUndefined();
  });

  it('sem conta informada nem consulta o banco', async () => {
    expect(await cardInvoiceBillingDate('u1', { accountId: null, transactionDate: '2026-11-29' })).toBeUndefined();
    expect(mockFindFirst).not.toHaveBeenCalled();
  });
});
