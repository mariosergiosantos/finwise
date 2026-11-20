import { invoiceDueDate } from './card-cycle';

// Fecha dia 10, vence dia 17: a compra até o dia 10 cai na fatura que vence no dia 17 do MESMO mês;
// a de depois do fechamento, na do mês seguinte.
describe('invoiceDueDate', () => {
  it('compra até o dia do fechamento cai na fatura que vence neste mês (vencimento depois do fechamento)', () => {
    expect(invoiceDueDate('2026-11-05', 10, 17)).toBe('2026-11-17');
    expect(invoiceDueDate('2026-11-10', 10, 17)).toBe('2026-11-17');
  });

  it('compra depois do fechamento cai na fatura seguinte', () => {
    expect(invoiceDueDate('2026-11-11', 10, 17)).toBe('2026-12-17');
  });

  // Fecha dia 25, vence dia 5: o vencimento é no mês seguinte ao do fechamento.
  it('vencimento antes do fechamento (dia menor) vence no mês seguinte ao do fechamento', () => {
    expect(invoiceDueDate('2026-11-20', 25, 5)).toBe('2026-12-05');
    expect(invoiceDueDate('2026-11-26', 25, 5)).toBe('2027-01-05');
  });

  it('vira o ano', () => {
    expect(invoiceDueDate('2026-12-20', 10, 17)).toBe('2027-01-17');
  });

  it('dia que não existe no mês (31 em fevereiro) vale o último dia do mês', () => {
    expect(invoiceDueDate('2026-02-01', 28, 31)).toBe('2026-02-28');
    expect(invoiceDueDate('2028-02-01', 28, 31)).toBe('2028-02-29');
  });

  it('fechamento no dia 31 e compra no dia 30 de abril cai na fatura de abril (fecha no último dia)', () => {
    expect(invoiceDueDate('2026-04-30', 31, 10)).toBe('2026-05-10');
  });
});
