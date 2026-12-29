import { invoiceDueDate } from '../accounts/card-cycle';
import { cardInvoices, closingDate, invoiceMonth, openInvoiceMonth, paymentsOfOtherCards, type BillPayment, type CardInput, type CardRow } from './card-invoices';
import { addDays, dayInMonth } from './forecast-dates';

const TODAY = '2026-12-28';
const END = '2027-03-28';
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
let seq = 0;
const row = (over: Partial<Omit<CardRow, 'transactionDate' | 'billingDate'>> & { on: string; bill?: string }): CardRow => {
  const { on, bill, ...rest } = over;
  return {
    id: `r${(seq += 1)}`, billId: null, type: 'expense', amount: 100, description: 'LOJA', excludedFromTotals: false, installmentNumber: null, installmentsTotal: null,
    recurringTransactionId: null, transactionDate: day(on), billingDate: day(bill ?? on), billingMonth: null, billingMonthLockedAt: null, source: 'manual', ...rest,
  };
};
// Fecha dia 3, vence dia 10.
const card = (over: Partial<CardInput> = {}): CardInput => ({
  id: 'c1', cycle: { dueDay: 10, closingDay: 3 }, bills: [], rows: [], scheduled: [], ...over,
});
const paid = (on: string, amount: number) => row({ on, type: 'income', amount, description: 'Pagamento recebido' });
const debit = (date: string, cents: number, pairedTransactionId: string | null = null): BillPayment => ({ date, cents, pairedTransactionId });
const run = (input: Partial<CardInput>, payments: Parameters<typeof cardInvoices>[1] = [], today = TODAY) => cardInvoices(card(input), payments, today, END);

describe('ciclo', () => {
  it.each([[3, 10], [25, 5], [31, 10], [10, 10], [28, 31]])('fecha %i e vence %i: mesma fatura do cálculo dos cartões', (closingDay, dueDay) => {
    for (let date = '2026-01-01'; date < '2027-03-05'; date = addDays(date, 1)) {
      expect(dayInMonth(invoiceMonth({ closingDay, dueDay }, date), dueDay)).toBe(invoiceDueDate(date, closingDay, dueDay));
    }
  });

  it('sem dia de fechamento, fecha uma semana antes de vencer', () => {
    expect(closingDate({ dueDay: 10, closingDay: null }, '2027-01')).toBe('2027-01-03');
    expect(closingDate({ dueDay: 5, closingDay: null }, '2027-01')).toBe('2026-12-29');
  });
});

describe('cartão manual', () => {
  it('soma as compras de cada fatura, abate estorno e ignora pagamento', () => {
    expect(run({
      rows: [
        row({ on: '2026-12-20', amount: 100.1 }), row({ on: '2027-01-02', amount: 50 }), row({ on: '2027-01-03', amount: 7 }),
        row({ on: '2026-12-21', type: 'income', amount: 30, description: 'ESTORNO LOJA' }),
        row({ on: '2026-12-10', type: 'income', amount: 900, description: 'Pagamento recebido' }),
        row({ on: '2026-12-22', amount: 500, excludedFromTotals: true }),
      ],
    })).toEqual([
      { month: '2027-01', date: '2027-01-10', cents: 12010, status: 'open' },
      { month: '2027-02', date: '2027-02-10', cents: 700, status: 'future' },
    ]);
  });

  it('fechada e não paga vale o que falta; vencida há mais de cinco dias, não entra', () => {
    const rows = [row({ on: '2026-12-01', amount: 200 }), row({ on: '2026-12-06', type: 'income', amount: 50, description: 'Pagamento parcial' })];
    expect(run({ rows }, [], '2026-12-07')).toEqual([{ month: '2026-12', date: '2026-12-10', cents: 15000, status: 'closed' }]);
    expect(run({ rows })).toEqual([]);
  });

  it('compra no dia do fechamento já é da próxima fatura', () => {
    expect(run({ rows: [row({ on: '2027-01-02', amount: 10 }), row({ on: '2027-01-03', amount: 20 })] }).map(({ month, cents }) => [month, cents]))
      .toEqual([['2027-01', 1000], ['2027-02', 2000]]);
  });

  it('vale o mês de competência gravado, e o da fatura vinculada antes dele', () => {
    const billingMonth = day('2027-02-01');
    expect(run({ rows: [row({ on: '2026-12-20', bill: '2027-01-10', billingMonth })] })[0]).toMatchObject({ month: '2027-02', cents: 10000 });
    const bills = [{ id: 'b1', dueDate: day('2027-01-10'), totalAmount: 100 }];
    expect(run({ bills, rows: [row({ on: '2026-12-20', billId: 'b1', billingMonth })] }).map(({ month }) => month)).toEqual(['2027-01']);
  });

  it('parcela movida à mão muda só a dela: as que faltam seguem o calendário', () => {
    const moved = row({
      on: '2026-12-20', amount: 50, installmentNumber: 1, installmentsTotal: 3, description: 'TV 01/03',
      billingMonth: day('2027-03-01'), billingMonthLockedAt: day('2026-12-21'),
    });
    expect(run({ rows: [moved] }).map(({ month, cents }) => [month, cents])).toEqual([['2027-02', 5000], ['2027-03', 10000]]);
  });

  it('parcela do banco movida à mão: a projeção não segue o mês que o banco previu', () => {
    // Fecha dia 25 e vence dia 5: a compra de 10/12 vence em janeiro, mas o banco previu dezembro.
    const moved = row({
      on: '2026-12-10', bill: '2026-12-01', source: 'open_finance', amount: 300, installmentNumber: 3, installmentsTotal: 5, description: 'TV 03/05',
      billingMonth: day('2027-02-01'), billingMonthLockedAt: day('2026-12-11'),
    });
    expect(run({ cycle: { dueDay: 5, closingDay: 25 }, rows: [moved] }).map(({ month, cents }) => [month, cents])).toEqual([['2027-02', 60000], ['2027-03', 30000]]);
  });

  it('projeta as parcelas que faltam e soma os lançamentos cadastrados no cartão', () => {
    const result = run({
      rows: [
        row({ on: '2026-12-15', amount: 40, installmentNumber: 1, installmentsTotal: 3, description: 'TV 01/03' }),
        // Parcela de lançamento cadastrado: as próximas vêm em `scheduled`, e não podem contar duas vezes.
        row({ on: '2026-12-16', amount: 10, installmentNumber: 1, installmentsTotal: 3, recurringTransactionId: 'r1' }),
      ],
      scheduled: [{ date: '2027-01-16', cents: 1000, month: '2027-02' }],
    });
    expect(result.map(({ month, cents }) => [month, cents])).toEqual([['2027-01', 5000], ['2027-02', 5000], ['2027-03', 4000]]);
  });
});

describe('cartão conectado', () => {
  const bills = [{ id: 'b1', dueDate: day('2027-01-11'), totalAmount: 300 }];
  const connected = { bills, rows: [] as CardRow[] };

  it('usa o total e o vencimento da fatura do banco e o mês de fatura que ele informou', () => {
    expect(run({ ...connected, rows: [row({ on: '2026-12-20', bill: '2027-01-01' }), row({ on: '2026-12-21', bill: '2027-02-01', amount: 80 })] }, [], '2027-01-05')).toEqual([
      { month: '2027-01', date: '2027-01-11', cents: 30000, status: 'closed' },
      { month: '2027-02', date: '2027-02-10', cents: 8000, status: 'open' },
    ]);
  });

  it.each([
    ['pagamento já no cartão', [row({ on: '2027-01-06', type: 'income', amount: 300, description: 'Pagamento recebido' })], []],
    ['só o débito na conta, ainda sem o crédito no cartão', [], [debit('2027-01-06', 30000)]],
  ])('fatura paga não entra: %s', (_name, rows, payments) => {
    expect(run({ ...connected, rows }, payments, '2027-01-07')).toEqual([]);
  });

  it('fatura do banco ainda incompleta: soma as compras do mês que vieram depois, até ser paga', () => {
    const input = {
      cycle: { dueDay: 3, closingDay: 27 }, bills: [{ id: 'jan', dueDate: day('2027-01-04'), totalAmount: 7150.07 }],
      rows: [
        row({ on: '2026-12-20', billId: 'jan' }), row({ on: '2026-12-24', amount: 965.4 }), row({ on: '2026-12-22', type: 'income', amount: 73, description: 'ESTORNO LOJA' }),
        // Anterior à última da fatura: não se sabe por que ficou de fora, e o total do banco manda.
        row({ on: '2026-12-10', amount: 40 }),
      ],
    };
    expect(run(input)).toEqual([{ month: '2027-01', date: '2027-01-04', cents: 804247, status: 'closed' }]);
    expect(run(input, [debit('2026-12-28', 715007)])).toEqual([]);
  });

  it('o pagamento da fatura anterior não quita a atual', () => {
    const rows = [row({ on: '2026-12-10', type: 'income', amount: 300, description: 'Pagamento recebido' })];
    expect(run({ ...connected, rows }, [debit('2026-12-10', 30000)], '2027-01-05')).toHaveLength(1);
  });
});

describe('casos da revisão', () => {
  const months = (invoices: ReturnType<typeof run>) => invoices.map(({ month, cents }) => [month, cents]);

  it('banco sem dia de fechamento: pagamento logo depois de a fatura chegar vale', () => {
    const input = { cycle: { dueDay: 10, closingDay: null }, bills: [{ id: 'b1', dueDate: day('2027-01-10'), totalAmount: 3000 }] };
    expect(run({ ...input, rows: [paid('2027-01-02', 3000)] }, [], '2027-01-05')).toEqual([]);
    expect(run(input, [debit('2027-01-02', 300000)], '2027-01-05')).toEqual([]);
  });

  it('vencida no fim de semana e ainda não paga pesa hoje', () => {
    const bills = [{ id: 'b1', dueDate: day('2026-12-26'), totalAmount: 2000 }];
    expect(run({ cycle: { dueDay: 26, closingDay: 19 }, bills })).toEqual([{ month: '2026-12', date: TODAY, cents: 200000, status: 'closed' }]);
  });

  it.each([
    ['centavos diferentes entre as parcelas', ['CURSO 1/3', 'CURSO 2/3'], [333.34, 333.33], 3, [['2027-01', 33333], ['2027-02', 33334]]],
    ['texto "parcela n de N"', ['LOJA PARCELA 1 DE 4', 'LOJA PARCELA 2 DE 4'], [200, 200], 4, [['2027-01', 20000], ['2027-02', 20000], ['2027-03', 20000]]],
  ])('a mesma compra não é projetada duas vezes: %s', (_name, descriptions, amounts, total, expected) => {
    const rows = ['2026-11-20', '2026-12-20'].map((on, index) =>
      row({ on, description: descriptions[index], amount: amounts[index], installmentNumber: index + 1, installmentsTotal: total }));
    expect(months(run({ rows }))).toEqual(expected);
  });

  it('compras diferentes na mesma loja seguem separadas', () => {
    const rows = [100, 250].map((amount) => row({ on: '2026-12-20', amount, description: 'LOJA 1/2', installmentNumber: 1, installmentsTotal: 2 }));
    expect(months(run({ rows }))).toEqual([['2027-01', 35000], ['2027-02', 35000]]);
  });

  it('pagamento antecipado abate a fatura aberta, mas o que quitou a anterior não', () => {
    const rows = [row({ on: '2026-12-20', amount: 1000 })];
    expect(months(run({ rows: [...rows, paid('2026-12-27', 400)] }))).toEqual([['2027-01', 60000]]);
    // A de dezembro (R$ 300) foi paga no dia 10; o segundo pagamento já é da aberta.
    const previous = row({ on: '2026-11-20', amount: 300 });
    expect(months(run({ rows: [previous, ...rows, paid('2026-12-10', 300)] }))).toEqual([['2027-01', 100000]]);
    expect(months(run({ rows: [previous, ...rows, paid('2026-12-10', 300), paid('2026-12-27', 1000)] }))).toEqual([]);
    // Sem o valor da anterior, o pago até o vencimento é dela.
    expect(months(run({ rows: [...rows, paid('2026-12-10', 300)] }))).toEqual([['2027-01', 100000]]);
  });

  it('o mês vem da fatura vinculada; sem mês informado, do ciclo do cartão', () => {
    const bills = [{ id: 'b1', dueDate: day('2026-12-10'), totalAmount: 50 }];
    expect(months(run({ bills, rows: [row({ on: '2026-12-20', amount: 900 }), row({ on: '2026-12-02', bill: '2027-01-01', billId: 'b1' })] }))).toEqual([['2027-01', 90000]]);
  });

  it('a fatura do banco que chegou antes do dia estimado já fechou: a aberta é a seguinte', () => {
    const bills = [{ id: 'b1', dueDate: day('2027-01-10'), totalAmount: 100 }];
    expect(openInvoiceMonth({ cycle: { dueDay: 10, closingDay: 3 }, bills }, TODAY)).toBe('2027-02');
    expect(run({ bills, rows: [row({ on: '2026-12-27', bill: '2027-02-01', amount: 30 })] }).map(({ status }) => status)).toEqual(['closed', 'open']);
  });
});

describe('paymentsOfOtherCards', () => {
  const credit = paid('2026-12-11', 300);
  it('tira os pagamentos dos cartões da lista, pelo par ou por valor e data', () => {
    const other = debit('2026-12-10', 90000);
    expect(paymentsOfOtherCards([debit('2026-12-10', 30000), debit('2026-11-10', 5000, credit.id), other], [card({ rows: [credit] })])).toEqual([other]);
  });

  it('cartão da lista que nunca mostrou pagamento: na dúvida, nenhum', () => {
    expect(paymentsOfOtherCards([debit('2026-12-10', 90000)], [card({ rows: [credit] }), card({ id: 'c2' })])).toEqual([]);
  });
});
