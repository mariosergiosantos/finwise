jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findMany: jest.fn() },
    transaction: { groupBy: jest.fn(), findMany: jest.fn() },
    recurringTransaction: { findMany: jest.fn() },
    financing: { findMany: jest.fn() },
    forecastIgnoredItem: { findMany: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { CashForecastService } from './cash-forecast.service';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const NOW = new Date('2026-12-28T15:00:00Z');
const service = new CashForecastService(() => NOW);
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

const account = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: id, type: 'checking', source: 'manual', initialBalance: '0', providerBalance: null, archivedAt: null,
  closingDay: null, dueDay: null, closeDate: null, dueDate: null, bills: [], ...over,
});
const bank = account('banco', { initialBalance: '1000' });
const card = account('cartao', { type: 'credit_card', closingDay: 3, dueDay: 10 });

let seq = 0;
const tx = (accountId: string, date: string, amount: number, description: string, over: Record<string, unknown> = {}) => ({
  id: `t${(seq += 1)}`, accountId, type: 'expense', description, amount: String(amount), offsetAmount: '0', transactionDate: day(date), billingDate: day(date),
  recurringTransactionId: null, excludedFromTotals: false, installmentNumber: null, installmentsTotal: null, billId: null, transferGroupId: null, pairedTransactionId: null,
  billingMonth: null, billingMonthLockedAt: null, investmentMovementId: null, subCategory: null, ...over,
});
const rule = (over: Record<string, unknown> = {}) => ({
  id: 'fixo', accountId: 'banco', description: 'Aluguel', amount: '200', type: 'expense', startDate: day('2026-01-05'), dayOfMonth: 5,
  totalInstallments: null, nextOccurrence: 12, ...over,
});
const loan = (over: Record<string, unknown> = {}) => ({
  id: 'carro', name: 'Carro', monthlyPayment: '300', startDate: day('2025-03-15'), installmentsTotal: 48, installmentsPaid: 20, ...over,
});

interface Scenario {
  accounts?: unknown[]; nets?: unknown[]; history?: unknown[]; future?: unknown[]; payments?: unknown[]; cards?: unknown[]; rules?: unknown[]; financings?: unknown[]; ignored?: string[];
}
function arrange({ accounts = [bank], nets = [], history = [], future = [], payments = [], cards = [], rules = [], financings = [], ignored = [] }: Scenario) {
  db.account.findMany.mockResolvedValue(accounts);
  db.transaction.groupBy.mockResolvedValue(nets);
  db.transaction.findMany.mockResolvedValueOnce(history).mockResolvedValueOnce(future).mockResolvedValueOnce(payments).mockResolvedValueOnce(cards);
  db.recurringTransaction.findMany.mockResolvedValue(rules);
  db.financing.findMany.mockResolvedValue(financings);
  db.forecastIgnoredItem.findMany.mockResolvedValue(ignored.map((itemKey) => ({ itemKey })));
}
const brief = (result: Awaited<ReturnType<CashForecastService['forecast']>>) =>
  result.items.map(({ date, origin, type, amount }) => [date, origin, type, amount]);
const monthly = (amount: number, description: string, dayOfMonth: string, over: Record<string, unknown> = {}) =>
  ['2026-10', '2026-11', '2026-12'].map((month) => tx('banco', `${month}-${dayOfMonth}`, amount, description, over));

beforeEach(() => { jest.resetAllMocks(); });

describe('forecast', () => {
  it('sem nada além do saldo: linha reta, sem média, do saldo das contas', async () => {
    arrange({ nets: [{ accountId: 'banco', type: 'income', _sum: { amount: '500.10' } }, { accountId: 'banco', type: 'expense', _sum: { amount: '0.10' } }, { accountId: null, type: 'income', _sum: { amount: '9' } }] });
    const result = await service.forecast('u1', 7);
    expect(result).toMatchObject({ startBalance: 1500, items: [], averageMonthlySpending: null, cardsWithoutCycle: [], negativeOn: { certain: null, realistic: null } });
    expect(result.days).toHaveLength(8);
    expect(result.days[7]).toEqual({ date: '2027-01-04', certain: 1500, realistic: null });
  });

  it('conta de investimento e arquivada ficam fora da consulta; ignorados são os de quem olha', async () => {
    arrange({});
    await service.forecast('u1', 30);
    expect(db.account.findMany.mock.calls[0][0].where).toEqual({ AND: [{ userId: 'u1' }, { archivedAt: null, type: { not: 'investment' } }] });
    expect(db.forecastIgnoredItem.findMany.mock.calls[0][0].where).toEqual({ userId: 'u1' });
  });

  it('visão familiar: regra sem conta só aparece para o dono, e só entra item compartilhado', async () => {
    arrange({});
    await service.forecast({ requesterId: 'u1', mode: 'member', sharedOwnerIds: ['u2'], includeOwn: false }, 30);
    expect(db.recurringTransaction.findMany.mock.calls[0][0].where.OR).toEqual([{ accountId: { in: ['banco'] } }]);
    expect(db.financing.findMany.mock.calls[0][0].where.AND[0]).toEqual({ userId: { in: ['u2'] }, sharedWithFamily: true });
  });

  it('fixos e parcelados: datas da regra, até a última parcela; o vencido que o job não gerou conta hoje', async () => {
    arrange({ rules: [rule(), rule({ id: 'parc', totalInstallments: 13, startDate: day('2025-12-27'), dayOfMonth: 27, nextOccurrence: 12, amount: '50' })] });
    expect(brief(await service.forecast('u1', 45))).toEqual([
      ['2026-12-28', 'recurring', 'expense', 50], ['2027-01-05', 'recurring', 'expense', 200], ['2027-02-05', 'recurring', 'expense', 200],
    ]);
  });

  it('o mesmo aluguel como fixo e detectado no extrato conta uma vez; o salário detectado entra', async () => {
    arrange({ rules: [rule()], history: [...monthly(205, 'ALUGUEL IMOBILIARIA', '06'), ...monthly(3000, 'SALARIO', '05', { type: 'income' })] });
    expect(brief(await service.forecast('u1', 30))).toEqual([['2027-01-05', 'recurring', 'expense', 200], ['2027-01-05', 'detected', 'income', 3000]]);
  });

  it('lançamento gerado por regra não vira recorrência detectada', async () => {
    arrange({ history: monthly(90, 'ACADEMIA', '10', { recurringTransactionId: 'antiga' }) });
    expect((await service.forecast('u1', 30)).items).toEqual([]);
  });

  it('cartão: fatura aberta parcial, parcelas futuras e lançamento fixo no cartão dentro da fatura', async () => {
    arrange({
      accounts: [bank, card, account('sem ciclo', { type: 'credit_card' })],
      cards: [tx('cartao', '2026-12-20', 60, 'TV 01/03', { installmentNumber: 1, installmentsTotal: 3 })],
      rules: [rule({ id: 'streaming', accountId: 'cartao', amount: '40', startDate: day('2026-01-15'), dayOfMonth: 15 })],
    });
    const result = await service.forecast('u1', 60);
    expect(result.items.map(({ key, date, description, amount, partial }) => [key, date, description, amount, partial])).toEqual([
      ['card:cartao:2027-01', '2027-01-10', 'Fatura cartao', 60, true],
      ['card:cartao:2027-02', '2027-02-10', 'Parcelas no cartão cartao', 100, false],
    ]);
    expect(result.cardsWithoutCycle).toEqual(['sem ciclo']);
  });

  it('parcelado cadastrado no cartão: uma parcela por fatura, mesmo com o dia que fevereiro não tem', async () => {
    arrange({
      accounts: [bank, account('cartao', { type: 'credit_card', closingDay: 31, dueDay: 10 })],
      rules: [rule({ accountId: 'cartao', amount: '100', startDate: day('2026-12-30'), dayOfMonth: 30, totalInstallments: 3, nextOccurrence: 0 })],
    });
    expect((await service.forecast('u1', 120)).items.map(({ date, amount }) => [date, amount])).toEqual([['2027-01-10', 100], ['2027-02-10', 100], ['2027-03-10', 100]]);
  });

  it('cartão conectado usa os dias que o banco informou', async () => {
    const connected = account('nu', { type: 'credit_card', source: 'open_finance', closeDate: day('2027-01-02'), bills: [{ id: 'b1', dueDate: day('2027-01-09'), totalAmount: '120.50' }] });
    arrange({ accounts: [connected] });
    expect(brief(await service.forecast('u1', 30))).toEqual([['2027-01-09', 'card_bill', 'expense', 120.5]]);
  });

  describe('financiamento', () => {
    it('entra na data da parcela, até acabar', async () => {
      arrange({ financings: [loan({ installmentsPaid: 47 })] });
      expect(brief(await service.forecast('u1', 90))).toEqual([['2027-01-15', 'financing', 'expense', 300]]);
    });

    it('não entra quando a parcela já aparece no extrato todo mês', async () => {
      arrange({ financings: [loan()], history: monthly(300, 'FINANC VEICULO', '15') });
      expect(brief(await service.forecast('u1', 30))).toEqual([['2027-01-15', 'detected', 'expense', 300]]);
    });

    it('parcela deste mês já paga não repete', async () => {
      arrange({ financings: [loan({ startDate: day('2025-03-30') })], history: [tx('banco', '2026-12-26', 300, 'BOLETO')] });
      expect(brief(await service.forecast('u1', 40))).toEqual([['2027-01-30', 'financing', 'expense', 300]]);
    });
  });

  describe('linha realista', () => {
    // 90 dias antes de 28/12 é 29/09.
    const old = tx('banco', '2026-06-01', 1, 'ANTIGO');

    it('desconta o gasto médio líquido de estorno, sem o que já está na lista', async () => {
      arrange({
        history: [old, ...monthly(500, 'CONDOMINIO', '20'), tx('banco', '2026-11-10', 900, 'MERCADO', { offsetAmount: '0' }), tx('banco', '2026-11-11', 700, 'LOJA', { offsetAmount: '700' })],
      });
      const result = await service.forecast('u1', 10);
      expect(result.averageMonthlySpending).toEqual({ accounts: 300, cards: 0 });
      expect(result.days[10]).toEqual({ date: '2027-01-07', certain: 1000, realistic: 900 });
    });

    it('gasto do cartão sai no vencimento; só a primeira parcela é compra nova', async () => {
      arrange({
        accounts: [bank, card],
        history: [old],
        cards: [
          tx('cartao', '2026-09-01', 1, 'ANTIGO'), tx('cartao', '2026-10-10', 810, 'MERCADO'), tx('cartao', '2026-10-12', 90, 'TV 1/2', { installmentNumber: 1, installmentsTotal: 2 }),
          tx('cartao', '2026-11-12', 90, 'TV 2/2', { installmentNumber: 2, installmentsTotal: 2 }),
        ],
      });
      const result = await service.forecast('u1', 14);
      expect(result.averageMonthlySpending).toEqual({ accounts: 0, cards: 300 });
      const at = (date: string) => result.days.find((entry) => entry.date === date)?.realistic;
      // 29/12 a 02/01 são cinco dias de compras na fatura que vence em 10/01: a do dia 03, do fechamento, vai para a próxima.
      expect([at('2027-01-09'), at('2027-01-10')]).toEqual([1000, 950]);
    });

    it('ignorar um detectado tira da linha certa e devolve o gasto à média', async () => {
      const history = [old, ...monthly(500, 'CONDOMINIO', '20')];
      arrange({ history, ignored: ['detected:banco:expense:condominio'] });
      const result = await service.forecast('u1', 30);
      expect(result.items).toEqual([expect.objectContaining({ origin: 'detected', ignored: true })]);
      expect(result.days[30].certain).toBe(1000);
      expect(result.averageMonthlySpending?.accounts).toBe(500);
    });

    it('com menos de 30 dias de histórico não chuta', async () => {
      arrange({ history: [tx('banco', '2026-12-10', 900, 'MERCADO')] });
      expect((await service.forecast('u1', 10)).averageMonthlySpending).toBeNull();
    });
  });
});

describe('casos da revisão', () => {
  const names = (result: Awaited<ReturnType<CashForecastService['forecast']>>) => result.items.map(({ date, description }) => [date, description]);

  it('lançamento com data futura sai do saldo de hoje, entra no dia dele e não é detectado de novo', async () => {
    const next = tx('banco', '2027-01-05', 1500, 'ALUGUEL');
    arrange({ history: [...monthly(1500, 'ALUGUEL', '05'), next], future: [next] });
    const result = await service.forecast('u1', 30);
    expect(brief(result)).toEqual([['2027-01-05', 'scheduled', 'expense', 1500]]);
    expect(db.transaction.groupBy.mock.calls[0][0].where.transactionDate).toEqual({ lt: day('2026-12-29') });
  });

  it('transferência futura entre duas contas da lista não aparece; para fora, sim', async () => {
    const leg = (over: Record<string, unknown>) => tx('banco', '2027-01-05', 100, 'TRANSFERENCIA', over);
    arrange({ future: [leg({ transferGroupId: 'g1' }), leg({ transferGroupId: 'g1', type: 'income' }), leg({ transferGroupId: 'g2' })] });
    expect((await service.forecast('u1', 30)).items).toHaveLength(1);
  });

  it('financiamento de valor parecido com o aluguel não some', async () => {
    arrange({ rules: [rule({ amount: '310' })], financings: [loan()] });
    expect(names(await service.forecast('u1', 30))).toEqual([['2027-01-05', 'Aluguel'], ['2027-01-15', 'Carro']]);
  });

  it('dois financiamentos iguais e um só no extrato: o outro continua na lista, em qualquer período', async () => {
    for (const days of [30, 60]) {
      arrange({ financings: [loan(), loan({ id: 'moto', name: 'Moto' })], history: monthly(300, 'FINANC BV', '27') });
      const january = names(await service.forecast('u1', days)).filter(([date]) => date <= '2027-01-27');
      expect(january).toEqual([['2027-01-15', 'Moto'], ['2027-01-27', 'FINANC BV']]);
    }
  });

  it('parcela que venceu no fim de semana conta hoje; financiamento que não começou, não', async () => {
    arrange({ financings: [loan({ startDate: day('2025-03-27') }), loan({ id: 'novo', name: 'Novo', startDate: day('2027-03-15') })] });
    expect(names(await service.forecast('u1', 20))).toEqual([['2026-12-28', 'Carro']]);
  });

  it('um fixo não apaga outro compromisso de mesmo valor', async () => {
    arrange({ rules: [rule({ description: 'Internet', amount: '99.90', dayOfMonth: 10, startDate: day('2026-01-10') })], history: monthly(99.9, 'ACADEMIA FIT', '12') });
    expect(names(await service.forecast('u1', 30))).toEqual([['2027-01-10', 'Internet'], ['2027-01-12', 'ACADEMIA FIT']]);
  });

  it('fixo sem conta é o mesmo do extrato: conta uma vez e sai da média', async () => {
    arrange({ rules: [rule({ accountId: null, amount: '1500' })], history: [tx('banco', '2026-06-01', 1, 'ANTIGO'), ...monthly(1600, 'ALUGUEL IMOB', '06')] });
    const same = await service.forecast('u1', 30);
    expect(names(same)).toEqual([['2027-01-05', 'Aluguel']]);
    expect(same.averageMonthlySpending?.accounts).toBe(0);

    // Sem série no extrato, o pagamento parecido do mesmo dia também sai da média.
    arrange({ rules: [rule({ accountId: null, description: 'Luz', amount: '180' })], history: [tx('banco', '2026-06-01', 1, 'ANTIGO'), tx('banco', '2026-12-06', 190, 'ENEL')] });
    expect((await service.forecast('u1', 30)).averageMonthlySpending?.accounts).toBe(0);
  });

  it('aplicação e resgate não são gasto médio nem recorrência; rendimento e aporte fixo continuam', async () => {
    const investment = { subCategory: { name: 'Investimentos', isSystem: true } };
    const withdrawal = { type: 'income', subCategory: { name: 'Resgate de investimento', isSystem: true } };
    const history = [
      tx('banco', '2026-09-01', 0, 'INICIO'),
      ...monthly(900, 'APLICACAO CDB', '10', investment), ...monthly(700, 'RESGATE CDB', '12', withdrawal),
      ...monthly(500, 'APORTE FUNDO', '15', { investmentMovementId: 'm1' }),
      ...monthly(15, 'RENDIMENTO', '20', { type: 'income', subCategory: { name: 'Dividendos/Rendimentos', isSystem: true } }),
    ];
    arrange({ history, rules: [rule({ description: 'Aporte mensal', ...investment })] });
    const result = await service.forecast('u1', 30);
    expect(brief(result)).toEqual([['2027-01-05', 'recurring', 'expense', 200], ['2027-01-20', 'detected', 'income', 15]]);
    expect(result.averageMonthlySpending).toEqual({ accounts: 0, cards: 0 });
  });

  it('categoria da pessoa com o mesmo nome não é investimento do sistema', async () => {
    arrange({ history: monthly(900, 'CLUBE', '10', { subCategory: { name: 'Investimentos', isSystem: false } }) });
    expect(brief(await service.forecast('u1', 30))).toEqual([['2027-01-10', 'detected', 'expense', 900]]);
  });

  it('ignorar um fixo devolve à média o que ele já lançou', async () => {
    const history = [tx('banco', '2026-06-01', 1, 'ANTIGO'), ...monthly(300, 'ACADEMIA', '10', { recurringTransactionId: 'fixo' })];
    arrange({ rules: [rule()], history });
    expect((await service.forecast('u1', 30)).averageMonthlySpending?.accounts).toBe(0);
    arrange({ rules: [rule()], history, ignored: ['recurring:fixo'] });
    expect((await service.forecast('u1', 30)).averageMonthlySpending?.accounts).toBe(300);
  });

  it('conta recém-conectada tem a própria janela na média', async () => {
    arrange({
      accounts: [bank, card],
      history: [tx('banco', '2026-11-18', 4000, 'MERCADO')],
      cards: [tx('cartao', '2026-01-10', 1, 'ANTIGO')],
    });
    expect((await service.forecast('u1', 30)).averageMonthlySpending).toEqual({ accounts: 3000, cards: 0 });
  });

  it('fatura de cartão que não está no app aparece pelo pagamento mensal', async () => {
    const payments = [2500, 3400, 3000].map((amount, index) => tx('banco', `2026-${10 + index}-10`, amount, 'PAGTO FATURA OUTRO BANCO'));
    arrange({ payments });
    expect(brief(await service.forecast('u1', 30))).toEqual([['2027-01-10', 'detected', 'expense', 3000]]);
  });

  it('sem conta de dinheiro não afirma saldo negativo', async () => {
    arrange({ accounts: [card], cards: [tx('cartao', '2026-12-20', 2000, 'TV')] });
    expect(await service.forecast('u1', 30)).toMatchObject({ hasCashAccount: false, negativeOn: { certain: null, realistic: null } });
  });
});

describe('ignorar', () => {
  it('grava uma vez só e apaga pelo dono', async () => {
    await service.ignore('u1', 'k');
    expect(db.forecastIgnoredItem.upsert).toHaveBeenCalledWith({ where: { userId_itemKey: { userId: 'u1', itemKey: 'k' } }, update: {}, create: { userId: 'u1', itemKey: 'k' } });
    await service.restore('u1', 'k');
    expect(db.forecastIgnoredItem.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1', itemKey: 'k' } });
  });
});
