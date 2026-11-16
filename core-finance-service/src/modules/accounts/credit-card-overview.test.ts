import {
  buildCreditCardOverview,
  isCardBillPayment,
  monthsRange,
  openBillMonth,
  type CardBillRow,
  type CardTransactionRow,
} from './credit-card-overview';

const NOW = new Date('2026-11-15T12:00:00.000Z');

const connectedCard = {
  id: 'card-1',
  source: 'open_finance',
  creditLimit: 22000,
  availableCreditLimit: 1015.87,
};

const tx = (overrides: Partial<CardTransactionRow>): CardTransactionRow => ({
  accountId: 'card-1',
  type: 'expense',
  amount: 100,
  description: 'Compra',
  excludedFromTotals: false,
  billingDate: new Date('2026-12-01T00:00:00.000Z'),
  ...overrides,
});

const bill = (dueDate: string, totalAmount: number): CardBillRow => ({
  accountId: 'card-1',
  dueDate: new Date(`${dueDate}T00:00:00.000Z`),
  totalAmount,
});

describe('isCardBillPayment', () => {
  it.each(['Pagamento recebido', 'PAGAMENTO COM SALDO', 'Pagamentos Validos Normais', 'Pagamento Efetuado'])(
    'reconhece "%s" como pagamento de fatura',
    (description) => {
      expect(isCardBillPayment(tx({ type: 'income', description }))).toBe(true);
    },
  );

  it('reconhece entrada ja marcada como fora dos totais', () => {
    expect(isCardBillPayment(tx({ type: 'income', description: 'Credito', excludedFromTotals: true }))).toBe(true);
  });

  it('estorno de compra nao e pagamento', () => {
    expect(isCardBillPayment(tx({ type: 'income', description: 'CREDITO AMAZONMKTPLC*Am' }))).toBe(false);
  });

  it('despesa nunca e pagamento, mesmo com a palavra na descricao', () => {
    expect(isCardBillPayment(tx({ type: 'expense', description: 'Pagamento de boleto parcelado' }))).toBe(false);
  });
});

describe('openBillMonth', () => {
  it('e o mes seguinte ao vencimento da ultima fatura fechada', () => {
    expect(openBillMonth(new Date('2026-11-03T00:00:00.000Z'), NOW)).toBe('2026-12');
  });

  it('vira o ano corretamente', () => {
    expect(openBillMonth(new Date('2026-12-10T00:00:00.000Z'), NOW)).toBe('2027-01');
  });

  it('sem fatura fechada usa o mes corrente', () => {
    expect(openBillMonth(null, NOW)).toBe('2026-11');
  });
});

describe('buildCreditCardOverview', () => {
  it('cartao conectado: limite utilizado, ultima fatura e estimativa da fatura em aberto', () => {
    const overview = buildCreditCardOverview(
      connectedCard,
      -20984.13,
      [bill('2026-11-03', 12085.29), bill('2026-10-03', 10293.61)],
      [
        tx({ amount: 7377.11 }),
        // pagamento da fatura de novembro, nao marcado pelo banco: nao pode abater
        tx({ type: 'income', amount: 11957.29, description: 'PAGAMENTO COM SALDO' }),
        // estorno real abate
        tx({ type: 'income', amount: 77.11, description: 'Estorno loja' }),
        // outro mes: parcela futura, fica fora da fatura em aberto
        tx({ amount: 999, billingDate: new Date('2027-01-01T00:00:00.000Z') }),
        // fora dos totais (ex.: transferencia), fica fora
        tx({ amount: 500, excludedFromTotals: true }),
      ],
      NOW,
    );

    expect(overview).toEqual({
      accountId: 'card-1',
      connected: true,
      creditLimit: 22000,
      availableCreditLimit: 1015.87,
      usedLimit: 20984.13,
      outstanding: 20984.13,
      lastClosedBill: { dueDate: '2026-11-03', totalAmount: 12085.29 },
      openBill: { month: '2026-12', estimatedAmount: 7300, partial: true },
    });
  });

  it('sem limite informado pelo banco, o limite utilizado cai para o total em aberto', () => {
    const overview = buildCreditCardOverview(
      { ...connectedCard, creditLimit: null, availableCreditLimit: null },
      -11605.88,
      [],
      [],
      NOW,
    );

    expect(overview.usedLimit).toBe(11605.88);
    expect(overview.creditLimit).toBeNull();
    expect(overview.lastClosedBill).toBeNull();
    expect(overview.openBill).toEqual({ month: '2026-11', estimatedAmount: 0, partial: true });
  });

  it('estimativa nunca fica negativa quando os estornos superam as compras', () => {
    const overview = buildCreditCardOverview(
      connectedCard,
      -100,
      [bill('2026-11-03', 100)],
      [tx({ amount: 50 }), tx({ type: 'income', amount: 300, description: 'Estorno' })],
      NOW,
    );

    expect(overview.openBill?.estimatedAmount).toBe(0);
  });

  it('evita erro de ponto flutuante na soma', () => {
    const overview = buildCreditCardOverview(
      connectedCard,
      -0.3,
      [],
      [tx({ amount: 0.1, billingDate: new Date('2026-11-01T00:00:00.000Z') }), tx({ amount: 0.2, billingDate: new Date('2026-11-01T00:00:00.000Z') })],
      NOW,
    );

    expect(overview.openBill?.estimatedAmount).toBe(0.3);
  });

  it('limite utilizado nunca e negativo', () => {
    const overview = buildCreditCardOverview({ ...connectedCard, creditLimit: 1000, availableCreditLimit: 1200 }, 0, [], [], NOW);

    expect(overview.usedLimit).toBe(0);
  });

  it('cartao manual: so o gasto acumulado, sem limite nem faturas', () => {
    const overview = buildCreditCardOverview(
      { id: 'manual-1', source: 'manual', creditLimit: null, availableCreditLimit: null },
      -350.4,
      [],
      [],
      NOW,
    );

    expect(overview).toEqual({
      accountId: 'manual-1',
      connected: false,
      creditLimit: null,
      availableCreditLimit: null,
      usedLimit: 350.4,
      outstanding: 350.4,
      lastClosedBill: null,
      openBill: null,
    });
  });

  it('cartao manual com saldo positivo (credito) nao gera divida', () => {
    const overview = buildCreditCardOverview({ id: 'manual-1', source: 'manual', creditLimit: null, availableCreditLimit: null }, 80, [], [], NOW);

    expect(overview.outstanding).toBe(0);
  });
});

describe('monthsRange', () => {
  it('cobre do primeiro dia do menor mes ate o inicio do mes seguinte ao maior', () => {
    expect(monthsRange(['2026-12', '2026-11', '2027-01'])).toEqual({
      gte: new Date('2026-11-01T00:00:00.000Z'),
      lt: new Date('2027-02-01T00:00:00.000Z'),
    });
  });

  it('sem meses nao ha intervalo', () => {
    expect(monthsRange([])).toBeNull();
  });
});
