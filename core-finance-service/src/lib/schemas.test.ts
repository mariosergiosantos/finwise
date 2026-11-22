import { MAX_MONEY_AMOUNT, calendarDateSchema, moneyAmountSchema, monthYearQuerySchema, paginationSchema } from './schemas';

describe('monthYearQuerySchema (mes corrente pelo relogio do Brasil, PLAN-02)', () => {
  afterEach(() => jest.useRealTimers());

  it('01:00 UTC de 1/jan e ainda 31/dez no Brasil: o padrao e dezembro do ano anterior', () => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T01:00:00.000Z'));

    expect(monthYearQuerySchema.parse({})).toEqual({ month: 12, year: 2026 });
  });

  it('valores informados vencem o padrao', () => {
    expect(monthYearQuerySchema.parse({ month: '3', year: '2025' })).toEqual({ month: 3, year: 2025 });
  });
});

describe('paginationSchema', () => {
  it('aplica defaults quando nao informado', () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, limit: 20 });
  });

  it('aceita valores validos dentro dos limites', () => {
    expect(paginationSchema.parse({ page: 3, limit: 50 })).toEqual({ page: 3, limit: 50 });
    expect(paginationSchema.parse({ page: '3', limit: '100' })).toEqual({ page: 3, limit: 100 });
  });

  it('rejeita limit acima do teto (999999999)', () => {
    expect(() => paginationSchema.parse({ limit: 999999999 })).toThrow();
  });

  it('rejeita limit negativo', () => {
    expect(() => paginationSchema.parse({ limit: -1 })).toThrow();
  });

  it('rejeita page 0', () => {
    expect(() => paginationSchema.parse({ page: 0 })).toThrow();
  });

  it('rejeita page negativo', () => {
    expect(() => paginationSchema.parse({ page: -1 })).toThrow();
  });

  it('rejeita page/limit nao inteiros', () => {
    expect(() => paginationSchema.parse({ page: 1.5 })).toThrow();
    expect(() => paginationSchema.parse({ limit: 10.5 })).toThrow();
  });
});

describe('calendarDateSchema', () => {
  it('aceita data de calendario no formato AAAA-MM-DD', () => {
    expect(calendarDateSchema.parse('2026-11-21')).toBe('2026-11-21');
    expect(calendarDateSchema.parse('2024-02-29')).toBe('2024-02-29');
  });

  it('recusa texto e formato errado', () => {
    expect(calendarDateSchema.safeParse('banana').success).toBe(false);
    expect(calendarDateSchema.safeParse('21/11/2026').success).toBe(false);
    expect(calendarDateSchema.safeParse('2026-11-21T10:00:00Z').success).toBe(false);
  });

  // new Date('2026-02-31') vira 03/03: a data inexistente nao pode ser deslocada em silencio.
  it('recusa dia que nao existe no mes', () => {
    expect(calendarDateSchema.safeParse('2026-02-31').success).toBe(false);
    expect(calendarDateSchema.safeParse('2025-02-29').success).toBe(false);
    expect(calendarDateSchema.safeParse('2026-13-01').success).toBe(false);
    expect(calendarDateSchema.safeParse('2026-04-00').success).toBe(false);
  });

  it('explica o erro em portugues', () => {
    const result = calendarDateSchema.safeParse('2026-02-31');
    expect(result.success ? '' : result.error.issues[0].message).toBe('Data inválida (use AAAA-MM-DD).');
  });
});

describe('moneyAmountSchema', () => {
  it('aceita valor positivo ate o teto da coluna Decimal(12,2)', () => {
    expect(moneyAmountSchema.parse(0.01)).toBe(0.01);
    expect(moneyAmountSchema.parse(MAX_MONEY_AMOUNT)).toBe(9999999999.99);
  });

  it('recusa zero, negativo, acima do teto e nao finito', () => {
    for (const value of [0, -1, 10000000000, 1e15, Infinity, NaN]) {
      expect(moneyAmountSchema.safeParse(value).success).toBe(false);
    }
  });
});
