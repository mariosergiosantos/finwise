import {
  occurrenceMonthsOnCreate,
  firstOccurrenceOnOrAfter,
  isValidDateOnly,
  monthsBetween,
  occurrenceDate,
  parseDateOnly,
  todayInBrazil,
} from './recurrence';

const d = (iso: string) => parseDateOnly(iso);
const iso = (date: Date) => date.toISOString().slice(0, 10);

describe('parseDateOnly / isValidDateOnly', () => {
  it('lê YYYY-MM-DD como meia-noite UTC', () => {
    expect(d('2026-11-10').toISOString()).toBe('2026-11-10T00:00:00.000Z');
  });

  it.each([['2026-11-10', true], ['2026-02-29', false], ['2026-02-28', true], ['2024-02-29', true], ['2026-13-01', false], ['10/11/2026', false], ['2026-1-1', false], ['', false]])(
    'valida %s',
    (value, expected) => {
      expect(isValidDateOnly(value)).toBe(expected);
    },
  );
});

describe('occurrenceDate', () => {
  it('a primeira ocorrência é a própria data de início', () => {
    expect(iso(occurrenceDate(d('2026-11-10'), 10, 0))).toBe('2026-11-10');
  });

  it('segue o mesmo dia nos meses seguintes, virando o ano', () => {
    expect([0, 1, 2, 3].map((i) => iso(occurrenceDate(d('2026-11-10'), 10, i)))).toEqual([
      '2026-11-10',
      '2026-12-10',
      '2027-01-10',
      '2027-02-10',
    ]);
  });

  it('dia 31 cai no último dia dos meses curtos e volta ao 31 quando o mês comporta', () => {
    const start = d('2026-01-31');
    expect([0, 1, 2, 3, 4].map((i) => iso(occurrenceDate(start, 31, i)))).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });

  it('respeita o ano bissexto', () => {
    expect(iso(occurrenceDate(d('2027-12-30'), 30, 2))).toBe('2028-02-29');
  });

  it('parcelamento longo atravessa vários anos sem deslocar o dia', () => {
    expect(iso(occurrenceDate(d('2026-03-15'), 15, 47))).toBe('2030-02-15');
  });
});

describe('todayInBrazil', () => {
  it('usa o dia de Brasília, não o do UTC (madrugada UTC ainda é a noite anterior no Brasil)', () => {
    // 01:00 UTC de 11/11 = 22:00 de 10/11 em Brasília.
    expect(iso(todayInBrazil(new Date('2026-11-11T01:00:00.000Z')))).toBe('2026-11-10');
    expect(iso(todayInBrazil(new Date('2026-11-11T12:00:00.000Z')))).toBe('2026-11-11');
  });

  it('usa a hora atual quando não recebe uma', () => {
    expect(todayInBrazil().getTime()).not.toBeNaN();
  });
});

describe('firstOccurrenceOnOrAfter', () => {
  const start = d('2026-01-10');

  it('devolve a própria ocorrência quando ela é hoje ou futura', () => {
    expect(firstOccurrenceOnOrAfter(start, 10, 0, d('2026-01-05'))).toBe(0);
    expect(firstOccurrenceOnOrAfter(start, 10, 3, d('2026-04-10'))).toBe(3);
  });

  it('pula os meses em que a regra ficou pausada', () => {
    // Parada desde o índice 2 (março); hoje é 20/08: a próxima é a de 10/09 (índice 8).
    expect(firstOccurrenceOnOrAfter(start, 10, 2, d('2026-08-20'))).toBe(8);
  });

  it('se hoje é o dia da ocorrência, ela ainda é gerada', () => {
    expect(firstOccurrenceOnOrAfter(start, 10, 0, d('2026-08-10'))).toBe(7);
  });

  it('funciona com muitos meses de atraso e com dia 31', () => {
    expect(firstOccurrenceOnOrAfter(d('2024-01-31'), 31, 0, d('2026-11-14'))).toBe(34);
  });
});

describe('monthsBetween', () => {
  it('conta meses de calendário, com sinal', () => {
    expect(monthsBetween(d('2026-11-30'), d('2027-01-01'))).toBe(2);
    expect(monthsBetween(d('2027-01-01'), d('2026-11-30'))).toBe(-2);
    expect(monthsBetween(d('2026-11-01'), d('2026-11-30'))).toBe(0);
  });
});

describe('occurrenceMonthsOnCreate', () => {
  const start = (iso: string) => parseDateOnly(iso);
  const today = start('2026-11-14');

  it('conta, por mês, as ocorrências que saem na hora (as que já venceram)', () => {
    expect(occurrenceMonthsOnCreate(start('2026-09-10'), 10, null, today)).toEqual([
      { year: 2026, month: 9, count: 1 },
      { year: 2026, month: 10, count: 1 },
      { year: 2026, month: 11, count: 1 },
    ]);
  });

  it('parcelado para na última parcela', () => {
    expect(occurrenceMonthsOnCreate(start('2026-09-10'), 10, 2, today)).toEqual([
      { year: 2026, month: 9, count: 1 },
      { year: 2026, month: 10, count: 1 },
    ]);
  });

  it('data futura: reserva uma vaga no mês da primeira ocorrência', () => {
    expect(occurrenceMonthsOnCreate(start('2026-12-05'), 5, null, today)).toEqual([{ year: 2026, month: 12, count: 1 }]);
  });

  it('respeita o teto de ocorrências geradas de uma vez', () => {
    const months = occurrenceMonthsOnCreate(start('2025-12-01'), 1, null, today, 3);
    expect(months.reduce((total, entry) => total + entry.count, 0)).toBe(3);
  });
});
