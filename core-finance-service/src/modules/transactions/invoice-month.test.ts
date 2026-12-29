import { matchesWhere } from '../../test/where-matcher';
import { invoiceMonthWhere, monthRangeFilter, monthSpanFilter, statementDate } from './invoice-month';

describe('monthSpanFilter', () => {
  it('vai do 1o dia do mes inicial ao ultimo instante do mes final', () => {
    expect(monthSpanFilter(2026, 1, 2026, 3)).toEqual({
      gte: new Date(Date.UTC(2026, 0, 1)),
      lte: new Date(Date.UTC(2026, 2, 31, 23, 59, 59, 999)),
    });
  });

  it('cruza a virada do ano', () => {
    expect(monthSpanFilter(2025, 11, 2026, 2)).toEqual({
      gte: new Date(Date.UTC(2025, 10, 1)),
      lte: new Date(Date.UTC(2026, 1, 28, 23, 59, 59, 999)),
    });
  });

  it('respeita ano bissexto no ultimo dia do mes final', () => {
    expect(monthSpanFilter(2028, 1, 2028, 2).lte).toEqual(new Date(Date.UTC(2028, 1, 29, 23, 59, 59, 999)));
  });

  it('com um mes so, e igual ao filtro do mes', () => {
    expect(monthSpanFilter(2026, 5, 2026, 5)).toEqual(monthRangeFilter(2026, 5));
  });
});

const date = (value: string) => new Date(`${value}T00:00:00.000Z`);
const row = (over: Record<string, unknown> = {}) => ({
  billId: 'bill-1',
  bill: { dueDate: date('2026-12-05') },
  billingDate: date('2026-12-01'),
  billingMonth: date('2026-12-01'),
  billingMonthLockedAt: null,
  ...over,
});
const inMonth = (input: unknown, month: number) => matchesWhere(input, invoiceMonthWhere(monthRangeFilter(2026, month)!));

describe('invoiceMonthWhere', () => {
  it('sem ajuste, vale a fatura do banco ou, sem ela, o vencimento', () => {
    expect(inMonth(row(), 12)).toBe(true);
    expect(inMonth(row({ billId: null, bill: null, billingDate: date('2026-11-20') }), 11)).toBe(true);
  });

  it('com ajuste, a linha sai da fatura do banco e entra no mês escolhido', () => {
    const moved = row({ billingMonth: date('2026-11-01'), billingMonthLockedAt: date('2026-12-10') });

    expect(inMonth(moved, 11)).toBe(true);
    expect(inMonth(moved, 12)).toBe(false);
  });
});

describe('statementDate', () => {
  it('é o vencimento gravado, ou o mês escolhido quando a linha foi ajustada', () => {
    expect(statementDate(row({ billingMonth: date('2026-11-01') }))).toEqual(date('2026-12-01'));
    expect(statementDate(row({ billingMonth: date('2026-11-01'), billingMonthLockedAt: date('2026-12-10') }))).toEqual(date('2026-11-01'));
  });
});
