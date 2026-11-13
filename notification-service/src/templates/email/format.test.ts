import { formatDate, formatDateTime, formatMoney, formatPeriod } from './format';

describe('formatMoney', () => {
  it('usa o padrão brasileiro, com milhar', () => {
    expect(formatMoney(1234.5)).toMatch(/^R\$\s1\.234,50$/);
    expect(formatMoney(0)).toMatch(/^R\$\s0,00$/);
  });

  it('aceita o código da moeda em minúsculas e cai para BRL se for inválido', () => {
    expect(formatMoney(10, 'brl')).toMatch(/^R\$\s10,00$/);
    expect(formatMoney(10, 'usd')).toMatch(/US\$\s?10,00/);
    expect(formatMoney(10, 'não-é-moeda')).toMatch(/^R\$\s10,00$/);
  });
});

describe('formatDate / formatDateTime', () => {
  it('converte ISO para dd/mm/aaaa no fuso de Brasília', () => {
    expect(formatDate('2026-11-12T15:30:00.000Z')).toBe('12/11/2026');
    // 02:00 UTC ainda é o dia anterior em Brasília (UTC-3).
    expect(formatDate('2026-11-12T02:00:00.000Z')).toBe('11/11/2026');
    expect(formatDateTime('2026-11-12T15:30:00.000Z')).toBe('12/11/2026, 12:30');
  });

  it('devolve a entrada quando não é uma data válida', () => {
    expect(formatDate('agora')).toBe('agora');
    expect(formatDateTime('agora')).toBe('agora');
  });
});

describe('formatPeriod', () => {
  it('escreve o mês por extenso', () => {
    expect(formatPeriod(9, 2026)).toBe('setembro de 2026');
    expect(formatPeriod(12, 2026)).toBe('dezembro de 2026');
  });

  it('cai para mm/aaaa se o período for inválido', () => {
    expect(formatPeriod(Number.NaN, 2026)).toBe('NaN/2026');
  });
});
