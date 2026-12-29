import { planPurchaseDates, type PurchaseDateRow } from './purchase-date-backfill';

const row = (over: Partial<PurchaseDateRow>): PurchaseDateRow => ({
  id: 'a',
  accountId: 'card',
  externalId: null,
  description: 'LOJA X 03/06',
  amount: 50,
  installmentNumber: 3,
  installmentsTotal: 6,
  purchaseDate: null,
  ...over,
});

describe('planPurchaseDates', () => {
  it('preenche pela data de compra que o banco informa', () => {
    expect(planPurchaseDates([row({ externalId: 'p1' })], new Map([['p1', '2026-02-10']]))).toEqual([
      { id: 'a', purchaseDate: '2026-02-10' },
    ]);
  });

  it('linha sem par no banco herda a data de outra parcela da mesma compra', () => {
    const rows = [
      row({ id: 'bank', externalId: 'p1', description: 'LOJA X 02/06', installmentNumber: 2 }),
      row({ id: 'statement', description: 'Loja X 03/06' }),
    ];

    expect(planPurchaseDates(rows, new Map([['p1', '2026-02-10']]))).toContainEqual({ id: 'statement', purchaseDate: '2026-02-10' });
  });

  it('nao adivinha quando duas compras iguais têm datas diferentes', () => {
    const rows = [
      row({ id: 'x', purchaseDate: '2026-02-10' }),
      row({ id: 'y', purchaseDate: '2026-03-15' }),
      row({ id: 'z' }),
    ];

    expect(planPurchaseDates(rows, new Map())).toEqual([]);
  });

  it('não troca data já gravada nem mexe em quem não é parcela', () => {
    const rows = [
      row({ externalId: 'p1', purchaseDate: '2026-01-01' }),
      row({ id: 'b', installmentNumber: null, installmentsTotal: null }),
    ];

    expect(planPurchaseDates(rows, new Map([['p1', '2026-02-10']]))).toEqual([]);
  });
});
