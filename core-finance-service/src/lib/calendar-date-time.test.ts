import {
  calendarDateTimeToDate,
  isCalendarDateTime,
  mergeCalendarDateTime,
  normalizeCalendarDateTime,
} from './calendar-date-time';

describe('normalizeCalendarDateTime', () => {
  it('aceita so o dia e data com hora (T ou espaco)', () => {
    expect(normalizeCalendarDateTime('2026-04-30')).toBe('2026-04-30');
    expect(normalizeCalendarDateTime('2026-04-30T21:26')).toBe('2026-04-30T21:26:00');
    expect(normalizeCalendarDateTime('2026-04-30 21:26:10')).toBe('2026-04-30T21:26:10');
  });

  it('converte instante com fuso para o relogio de Brasilia', () => {
    expect(normalizeCalendarDateTime('2026-05-01T00:26:00Z')).toBe('2026-04-30T21:26:00');
    expect(normalizeCalendarDateTime('2026-04-30T21:26:00-03:00')).toBe('2026-04-30T21:26:00');
  });

  it('recusa dia ou hora inexistente', () => {
    expect(normalizeCalendarDateTime('2026-02-31')).toBeNull();
    expect(normalizeCalendarDateTime('29/02/2025')).toBeNull();
    expect(normalizeCalendarDateTime('2026-04-30T25:00')).toBeNull();
    expect(isCalendarDateTime('2026-04-30T21:26')).toBe(true);
    expect(isCalendarDateTime('30/04/2026')).toBe(false);
  });
});

describe('calendarDateTimeToDate', () => {
  it('grava o relogio de Brasilia nos componentes UTC', () => {
    expect(calendarDateTimeToDate('2026-04-30T21:26').toISOString()).toBe('2026-04-30T21:26:00.000Z');
    expect(calendarDateTimeToDate('2026-04-30').toISOString()).toBe('2026-04-30T00:00:00.000Z');
  });
});

describe('mergeCalendarDateTime', () => {
  it('mantem a hora gravada quando a edicao manda so o dia', () => {
    const existing = new Date('2026-04-29T21:26:00.000Z');
    expect(mergeCalendarDateTime('2026-04-30', existing).toISOString()).toBe('2026-04-30T21:26:00.000Z');
  });

  it('usa a hora enviada quando a edicao manda data e hora', () => {
    const existing = new Date('2026-04-29T21:26:00.000Z');
    expect(mergeCalendarDateTime('2026-04-30T08:15', existing).toISOString()).toBe('2026-04-30T08:15:00.000Z');
  });

  it('sem data existente fica so o dia', () => {
    expect(mergeCalendarDateTime('2026-04-30', undefined).toISOString()).toBe('2026-04-30T00:00:00.000Z');
  });
});
