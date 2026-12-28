import { buildDailyBalances, firstNegativeDate, type ForecastItem } from './forecast-calculator';

const TODAY = '2026-12-28';
const item = (date: string, cents: number, over: Partial<ForecastItem> = {}): ForecastItem => ({
  key: 'k', date, description: 'x', type: 'expense', cents, origin: 'recurring', ignored: false, ...over,
});

describe('buildDailyBalances', () => {
  it('sem gasto médio só existe a linha certa; ignorado não conta', () => {
    const balances = buildDailyBalances({
      startCents: 10000, today: TODAY, days: 3, average: null,
      items: [item(TODAY, 1000), item('2026-12-30', 5000, { type: 'income' }), item('2026-12-30', 700), item('2026-12-31', 99999, { ignored: true })],
    });
    expect(balances.map((day) => [day.date, day.certainCents, day.realisticCents])).toEqual([
      ['2026-12-28', 9000, null], ['2026-12-29', 9000, null], ['2026-12-30', 13300, null], ['2026-12-31', 13300, null],
    ]);
    expect(firstNegativeDate(balances, 'realisticCents')).toBeNull();
  });

  it('o gasto médio da conta sai por dia a partir de amanhã; o do cartão, junto, no vencimento', () => {
    const balances = buildDailyBalances({
      startCents: 1000, today: TODAY, days: 4, items: [],
      average: { accountCentsPerDay: 100.4, cards: [{ centsPerDay: 200, dueDateOf: (day) => (day <= '2026-12-30' ? '2026-12-31' : '2027-01-31') }] },
    });
    expect(balances.map((day) => day.realisticCents)).toEqual([1000, 900, 799, 299, 198]);
    expect(balances.every((day) => day.certainCents === 1000)).toBe(true);
  });

  it('negativo só na linha realista', () => {
    const balances = buildDailyBalances({ startCents: 250, today: TODAY, days: 5, items: [], average: { accountCentsPerDay: 100, cards: [] } });
    expect(firstNegativeDate(balances, 'certainCents')).toBeNull();
    expect(firstNegativeDate(balances, 'realisticCents')).toBe('2026-12-31');
  });
});
