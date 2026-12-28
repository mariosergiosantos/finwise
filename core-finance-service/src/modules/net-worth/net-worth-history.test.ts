import { buildNetWorthHistory, monthEnd, monthsEndingAt, type NetWorthInput } from './net-worth-history';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

function input(overrides: Partial<NetWorthInput> = {}): NetWorthInput {
  return {
    months: ['2026-10', '2026-11', '2026-12'],
    accounts: [],
    investments: [],
    financings: [],
    laterMovements: [],
    snapshots: [],
    ...overrides,
  };
}

const checking = { id: 'conta', isCard: false, connected: false, balance: 1000, archivedAt: null };
const card = { id: 'cartao', isCard: true, connected: true, balance: -500, archivedAt: null };
const fund = { id: 'fundo', active: true, value: 2000, startDate: day('2025-01-10'), updatedAt: day('2026-12-20') };
const loan = { id: 'carro', active: true, value: 800, startDate: day('2025-01-10'), updatedAt: day('2026-12-20') };
const move = (over: Partial<NetWorthInput['laterMovements'][number]>) => ({
  accountId: 'conta', type: 'income' as const, amount: 100, date: day('2026-12-05'), isBalanceAdjustment: false, ...over,
});

describe('meses', () => {
  it('lista os meses terminando no atual, virando o ano', () => {
    expect(monthsEndingAt(day('2027-02-15'), 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('o fim do mês respeita meses curtos', () => {
    expect(monthEnd('2028-02').toISOString()).toBe('2028-02-29T23:59:59.999Z');
  });
});

describe('buildNetWorthHistory', () => {
  it('mês corrente usa a conta do Dashboard: contas + investido - dívidas - cartões', () => {
    const result = buildNetWorthHistory(input({ accounts: [checking, card], investments: [fund], financings: [loan] }));

    expect(result.at(-1)).toEqual({
      month: '2026-12', accounts: 1000, investments: 2000, financings: 800, creditCards: 500, total: 1700, estimated: false, current: true,
    });
  });

  it('conta manual: desfaz os movimentos posteriores ao fim do mês e não é estimativa', () => {
    const result = buildNetWorthHistory(input({
      accounts: [checking],
      laterMovements: [
        move({ amount: 300 }),
        move({ type: 'expense', amount: 50.1, date: day('2026-11-20') }),
      ],
    }));

    expect(result.map(({ accounts, total, estimated }) => ({ accounts, total, estimated }))).toEqual([
      { accounts: 750.1, total: 750.1, estimated: false },
      { accounts: 700, total: 700, estimated: false },
      { accounts: 1000, total: 1000, estimated: false },
    ]);
  });

  it('conta conectada: o valor gravado vale mais que a reconstrução, que é marcada como estimativa', () => {
    const result = buildNetWorthHistory(input({
      accounts: [{ ...checking, connected: true }],
      laterMovements: [move({})],
      snapshots: [{ itemId: 'conta', month: '2026-11', amount: 912.34 }],
    }));

    expect(result.map(({ accounts, estimated }) => ({ accounts, estimated }))).toEqual([
      { accounts: 900, estimated: true },
      { accounts: 912.34, estimated: false },
      { accounts: 1000, estimated: false },
    ]);
  });

  it('ajuste de saldo revela dinheiro que já existia: não é desfeito, e o passado vira estimativa', () => {
    // Extrato importado com -300 líquidos e saldo informado de 1000 em 28/12 (ajuste de +1300).
    const result = buildNetWorthHistory(input({
      accounts: [checking],
      laterMovements: [
        move({ type: 'expense', amount: 300, date: day('2026-11-20') }),
        move({ amount: 1300, date: day('2026-12-28'), isBalanceAdjustment: true }),
      ],
    }));
    expect(result.map(({ accounts, estimated }) => ({ accounts, estimated }))).toEqual([
      { accounts: 1300, estimated: true },
      { accounts: 1000, estimated: true },
      { accounts: 1000, estimated: false },
    ]);
  });

  it('cartão com crédito não vira dívida negativa', () => {
    const result = buildNetWorthHistory(input({ accounts: [{ ...card, balance: 40 }] }));
    expect(result.at(-1)).toMatchObject({ creditCards: 0, total: 0 });
  });

  it('antes da primeira gravação não inventa investimento, dívida nem total', () => {
    const result = buildNetWorthHistory(input({
      accounts: [checking],
      investments: [fund],
      financings: [loan],
      snapshots: [
        { itemId: 'fundo', month: '2026-11', amount: 1900 },
        { itemId: 'carro', month: '2026-11', amount: 850 },
      ],
    }));

    expect(result[0]).toMatchObject({ month: '2026-10', accounts: 1000, investments: null, financings: null, total: null, estimated: true });
    expect(result[1]).toMatchObject({ month: '2026-11', investments: 1900, financings: 850, total: 2050, estimated: false });
  });

  it('item que ainda não existia no mês vale zero, sem derrubar o total', () => {
    const result = buildNetWorthHistory(input({ accounts: [checking], investments: [{ ...fund, startDate: day('2026-12-01') }] }));
    expect(result[0]).toMatchObject({ investments: 0, total: 1000 });
  });

  it('item antigo cadastrado depois da primeira gravação não apaga o total dos meses já gravados', () => {
    const result = buildNetWorthHistory(input({
      investments: [fund, { ...fund, id: 'novo', value: 500 }],
      snapshots: [{ itemId: 'fundo', month: '2026-11', amount: 1900 }],
    }));
    expect(result[1]).toMatchObject({ investments: 1900, total: 1900, estimated: true });
  });

  it('servidor desligado o mês inteiro: repete o último valor gravado do item ativo', () => {
    const result = buildNetWorthHistory(input({
      investments: [fund],
      snapshots: [{ itemId: 'fundo', month: '2026-10', amount: 1800 }],
    }));
    expect(result[1]).toMatchObject({ investments: 1800, total: 1800, estimated: true });
  });

  it('investimento resgatado conta só nos meses gravados', () => {
    const result = buildNetWorthHistory(input({
      investments: [{ ...fund, active: false }],
      snapshots: [{ itemId: 'fundo', month: '2026-10', amount: 1800 }],
    }));
    expect(result.map((row) => row.investments)).toEqual([1800, 0, 0]);
  });

  it('resgatado antes da primeira gravação: o mês em que ainda podia existir fica sem registro', () => {
    const redeemed = { ...fund, active: false, updatedAt: day('2026-11-10') };
    const result = buildNetWorthHistory(input({ accounts: [checking], investments: [redeemed] }));
    expect(result.map((row) => row.total)).toEqual([null, 1000, 1000]);
    expect(result.map((row) => row.investments)).toEqual([null, 0, 0]);
  });

  it('conta arquivada conta só até o mês anterior ao arquivamento', () => {
    const result = buildNetWorthHistory(input({ accounts: [{ ...checking, archivedAt: day('2026-11-15') }] }));
    expect(result.map((row) => row.accounts)).toEqual([1000, 0, 0]);
  });

  it('sem nada cadastrado devolve zeros', () => {
    expect(buildNetWorthHistory(input({ months: ['2026-12'] }))).toEqual([
      { month: '2026-12', accounts: 0, investments: 0, financings: 0, creditCards: 0, total: 0, estimated: false, current: true },
    ]);
  });
});
