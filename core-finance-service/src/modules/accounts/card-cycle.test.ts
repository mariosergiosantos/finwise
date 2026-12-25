import {
  billingMonthForPurchase,
  billingMonthFromDueDate,
  closingMonthForPurchase,
  dueDateForBillingMonth,
  effectiveCycle,
  installmentBillingMonth,
  invoiceDueDate,
  resolveBillingMonth,
} from './card-cycle';

const C25_5 = { closingDay: 25, dueDay: 5 };
const C26_3 = { closingDay: 26, dueDay: 3 };
const C10_17 = { closingDay: 10, dueDay: 17 };

describe('closingMonthForPurchase', () => {
  it.each([
    ['2026-11-24', 25, '2026-11-01'],
    ['2026-11-25', 25, '2026-12-01'],
    ['2026-11-29', 25, '2026-12-01'],
    ['2026-12-28', 25, '2027-01-01'],
    // Fechamento 31 em fevereiro vale o último dia do mês.
    ['2027-02-27', 31, '2027-02-01'],
    ['2027-02-28', 31, '2027-03-01'],
    ['2028-02-28', 31, '2028-02-01'],
    ['2028-02-29', 31, '2028-03-01'],
    // Fechamento dia 1: toda compra vai para a fatura do mês seguinte.
    ['2026-11-01', 1, '2026-12-01'],
    ['2026-11-30', 1, '2026-12-01'],
    ['2026-11-09', 10, '2026-11-01'],
    ['2026-11-10', 10, '2026-12-01'],
  ])('compra em %s com fechamento %i entra em %s', (date, closingDay, month) => {
    expect(closingMonthForPurchase(date, closingDay)).toBe(month);
  });
});

// O mês de competência é o do VENCIMENTO da fatura.
describe('billingMonthForPurchase', () => {
  it.each([
    // Fecha 27, vence 3: dezembro é a fatura de 27/10 a 26/11.
    ['2026-10-27', { closingDay: 27, dueDay: 3 }, '2026-12-01'],
    ['2026-11-26', { closingDay: 27, dueDay: 3 }, '2026-12-01'],
    ['2026-11-27', { closingDay: 27, dueDay: 3 }, '2027-01-01'],
    // Fecha 10, vence 17: o vencimento é no próprio mês do fechamento.
    ['2026-11-09', C10_17, '2026-11-01'],
    ['2026-11-10', C10_17, '2026-12-01'],
  ])('compra em %s com ciclo %o conta em %s', (date, cycle, month) => {
    expect(billingMonthForPurchase(date, cycle)).toBe(month);
  });
});

describe('dueDateForBillingMonth e billingMonthFromDueDate', () => {
  it('o mês de competência é o do vencimento', () => {
    expect(dueDateForBillingMonth('2027-01-01', C26_3)).toBe('2027-01-03');
    expect(billingMonthFromDueDate('2027-01-03')).toBe('2027-01-01');
  });

  it('vence no próprio mês quando o dia do vencimento vem depois', () => {
    expect(dueDateForBillingMonth('2026-11-01', C10_17)).toBe('2026-11-17');
    expect(billingMonthFromDueDate('2026-11-17')).toBe('2026-11-01');
  });

  it('usa o último dia quando o mês não tem o dia do vencimento', () => {
    expect(dueDateForBillingMonth('2027-02-01', { closingDay: 20, dueDay: 31 })).toBe('2027-02-28');
  });
});

describe('installmentBillingMonth', () => {
  it('projeta 12 parcelas atravessando a virada do ano', () => {
    const months = Array.from({ length: 12 }, (_, i) => installmentBillingMonth('2026-12-01', i + 1));

    expect(months).toEqual([
      '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01', '2027-05-01',
      '2027-06-01', '2027-07-01', '2027-08-01', '2027-09-01', '2027-10-01', '2027-11-01',
    ]);
  });

  it('não pula fevereiro quando a primeira compra é em 29/01', () => {
    const first = billingMonthForPurchase('2027-01-29', { closingDay: 30, dueDay: 31 });

    expect([1, 2, 3].map((n) => installmentBillingMonth(first, n))).toEqual(['2027-01-01', '2027-02-01', '2027-03-01']);
  });
});

describe('effectiveCycle', () => {
  const bank = { closeDate: new Date('2026-11-10T00:00:00Z'), dueDate: new Date('2026-11-17T00:00:00Z') };

  it('o ciclo informado pela pessoa vale mais que o do banco', () => {
    expect(effectiveCycle({ ...bank, ...C26_3 })).toEqual(C26_3);
  });

  it('sem ciclo da pessoa usa os dias das datas do banco, campo a campo', () => {
    expect(effectiveCycle({ ...bank, closingDay: null, dueDay: null })).toEqual(C10_17);
    expect(effectiveCycle({ ...bank, closingDay: 26, dueDay: null })).toEqual({ closingDay: 26, dueDay: 17 });
  });

  it('é nulo quando falta fechamento ou vencimento', () => {
    expect(effectiveCycle({ closingDay: null, dueDay: 3, closeDate: null, dueDate: null })).toBeNull();
    expect(effectiveCycle({})).toBeNull();
  });
});

describe('resolveBillingMonth', () => {
  const base = { purchaseDate: '2026-11-29', cycle: C25_5 };

  it('é nulo sem ciclo, mesmo com fatura ou data informada', () => {
    expect(resolveBillingMonth({ ...base, cycle: null, billDueDate: '2027-01-05', billingDate: '2027-01-05' })).toBeNull();
  });

  it('calcula pela data da compra quando não há mais nada', () => {
    expect(resolveBillingMonth(base)).toBe('2027-01-01');
  });

  it('a fatura vinculada vence a data informada e o cálculo', () => {
    expect(resolveBillingMonth({ ...base, billDueDate: '2026-12-05', billingDate: '2027-03-05' })).toBe('2026-12-01');
  });

  it('a data de vencimento informada vence o cálculo', () => {
    expect(resolveBillingMonth({ ...base, billingDate: '2027-02-05' })).toBe('2027-02-01');
  });

  it('billingDate igual ao dia da compra conta como não informado (nunca outubro)', () => {
    expect(resolveBillingMonth({ ...base, billingDate: '2026-11-29' })).toBe('2027-01-01');
  });

  it('descarta vencimento anterior ao dia da compra', () => {
    expect(resolveBillingMonth({ ...base, billingDate: '2026-11-05' })).toBe('2027-01-01');
  });

  it('ignora billingDate de linha do Open Finance', () => {
    expect(resolveBillingMonth({ ...base, billingDate: '2027-02-05', source: 'open_finance' })).toBe('2027-01-01');
  });

  it('29/11 com ciclo 26/3 vence em 03/01 e conta em janeiro', () => {
    expect(resolveBillingMonth({ purchaseDate: '2026-11-29', cycle: C26_3 })).toBe('2027-01-01');
    expect(invoiceDueDate('2026-11-29', 26, 3)).toBe('2027-01-03');
  });

  // Ciclo 10/17: aqui o vencimento no próprio dia da compra passaria pelo descarte e daria novembro.
  it('compara só o dia: data com hora e billingDate do mesmo dia contam como não informado', () => {
    const late = { cycle: C10_17 };

    expect(resolveBillingMonth({ ...late, purchaseDate: '2026-11-29T14:30:00Z', billingDate: '2026-11-29' })).toBe('2026-12-01');
    expect(resolveBillingMonth({ ...late, purchaseDate: '2026-11-29', billingDate: '2026-11-29T00:00:00Z' })).toBe('2026-12-01');
  });

  it('estorno segue a mesma regra pela própria data', () => {
    expect(resolveBillingMonth({ purchaseDate: '2026-12-02', cycle: C25_5 })).toBe('2027-01-01');
    expect(resolveBillingMonth({ purchaseDate: '2026-12-26', cycle: C25_5 })).toBe('2027-02-01');
  });
});

// Fecha dia 10, vence dia 17: a compra antes do dia 10 cai na fatura que vence no dia 17 do MESMO mês;
// a do dia do fechamento em diante, na do mês seguinte.
describe('invoiceDueDate', () => {
  it('compra antes do dia do fechamento cai na fatura que vence neste mês', () => {
    expect(invoiceDueDate('2026-11-05', 10, 17)).toBe('2026-11-17');
    expect(invoiceDueDate('2026-11-09', 10, 17)).toBe('2026-11-17');
  });

  it('compra no dia do fechamento ou depois cai na fatura seguinte', () => {
    expect(invoiceDueDate('2026-11-10', 10, 17)).toBe('2026-12-17');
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

  it('fechamento no dia 31 fecha no último dia de abril: a compra do dia 30 vai para a fatura de maio', () => {
    expect(invoiceDueDate('2026-04-29', 31, 10)).toBe('2026-05-10');
    expect(invoiceDueDate('2026-04-30', 31, 10)).toBe('2026-06-10');
  });
});
