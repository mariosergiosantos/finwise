import { monthRangeFilter, monthSpanFilter } from './invoice-month';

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
