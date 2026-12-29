import { projectInstallments } from './installment-projection';

const row = (over: Record<string, unknown> = {}) => ({
  accountId: 'c1', description: 'TV 02/04', amount: '50.00', installmentNumber: 2, installmentsTotal: 4, month: '2026-12', ...over,
});

describe('projectInstallments', () => {
  it('repete as que vieram e projeta as que faltam, virando o ano', () => {
    expect(projectInstallments([row({ description: 'TV 01/04', installmentNumber: 1, month: '2026-11' }), row()]).map(({ month }) => month))
      .toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('sem o número da parcela não projeta', () => {
    expect(projectInstallments([row({ installmentNumber: null })])).toEqual([{ accountId: 'c1', month: '2026-12', amount: 50, projected: false }]);
  });

  it('compras diferentes não se misturam', () => {
    expect(projectInstallments([row({ installmentNumber: 4 }), row({ installmentNumber: 3, amount: '60' })])).toHaveLength(3);
  });
});
