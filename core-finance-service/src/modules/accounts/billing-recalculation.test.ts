import type { CardCycle } from './card-cycle';
import { planCardRecalculation, recalculateCardBilling, type RecalculationRow } from './billing-recalculation';

const C25_5: CardCycle = { closingDay: 25, dueDay: 5 };
const C10_17: CardCycle = { closingDay: 10, dueDay: 17 };
const date = (value: string) => new Date(`${value}T00:00:00.000Z`);

const row = (purchase: string, billingDate: string, over: Partial<RecalculationRow> = {}): RecalculationRow => ({
  id: 'tx-1',
  source: 'manual',
  externalId: null,
  transactionDate: date(purchase),
  billingDate: date(billingDate),
  billingMonth: null,
  billDueDate: null,
  installmentNumber: null,
  installmentStartDate: null,
  ...over,
});

/** `[billingMonth, billingDate]` que o plano deixa na linha (sem mudança = o que ela já tinha). */
function result(previous: CardCycle | null, cycle: CardCycle | null, input: RecalculationRow) {
  const [change] = planCardRecalculation({ previous, cycle, rows: [input] });
  const to = change?.to ?? { billingMonth: input.billingMonth, billingDate: input.billingDate };
  return [to.billingMonth?.toISOString().slice(0, 10) ?? null, to.billingDate.toISOString().slice(0, 10)];
}

describe('planCardRecalculation', () => {
  it('informar o ciclo leva a compra de 29/11 para janeiro (vencimento 05/01)', () => {
    expect(result(null, C25_5, row('2026-11-29', '2026-11-29'))).toEqual(['2027-01-01', '2027-01-05']);
  });

  it.each([
    ['fronteira nova', '2027-01-05'],
    ['fronteira antiga (dia do fechamento na fatura do mês)', '2026-12-05'],
  ])('vencimento calculado pelo ciclo anterior (%s) é derivado e recalculado', (_name, billingDate) => {
    const purchase = billingDate === '2026-12-05' ? '2026-11-25' : '2026-11-29';

    expect(result(C25_5, C10_17, row(purchase, billingDate))).toEqual(['2026-12-01', '2026-12-17']);
  });

  it('vencimento informado por importação é preservado e define o mês', () => {
    expect(result(C25_5, C10_17, row('2026-11-29', '2027-03-01'))).toEqual(['2027-03-01', '2027-03-01']);
  });

  it('linha da conciliação usa o vencimento mesmo quando coincide com o dia da compra', () => {
    const input = row('2026-11-01', '2026-11-01', { source: 'statement' });

    expect(result(null, C25_5, input)).toEqual(['2026-11-01', '2026-11-01']);
  });

  it.each([
    ['do banco', { source: 'open_finance' }],
    ['que veio do banco e virou manual', { source: 'manual', externalId: 'ext-1' }],
  ])('linha %s nunca muda o billingDate e ignora a previsão no mês', (_name, over) => {
    const input = row('2026-11-29', '2027-02-01', over);

    expect(result(null, C25_5, input)).toEqual(['2027-01-01', '2027-02-01']);
    expect(result(C25_5, null, { ...input, billingMonth: date('2026-12-01') })).toEqual([null, '2027-02-01']);
  });

  it('a fatura vinculada vale mais que a data da compra', () => {
    const input = row('2026-11-29', '2027-02-01', { source: 'open_finance', billDueDate: date('2026-12-05') });

    expect(result(null, C25_5, input)).toEqual(['2026-12-01', '2027-02-01']);
  });

  it('parcelas recorrentes são projetadas pela primeira, também ao trocar o ciclo', () => {
    const start = date('2027-01-29');
    const second = row('2027-02-28', '2027-02-28', { installmentNumber: 2, installmentStartDate: start });
    const C30_7 = { closingDay: 30, dueDay: 7 };

    expect(result(null, C30_7, second)).toEqual(['2027-03-01', '2027-03-07']);
    expect(result(C30_7, C25_5, { ...second, billingDate: date('2027-03-07') })).toEqual(['2027-04-01', '2027-04-05']);
  });

  it('limpar o ciclo devolve o vencimento derivado ao dia da compra e mantém o informado', () => {
    const derived = row('2026-11-29', '2027-01-05', { billingMonth: date('2026-12-01') });
    const informed = row('2026-11-29', '2027-03-01', { billingMonth: date('2027-03-01') });

    expect(result(C25_5, null, derived)).toEqual([null, '2026-11-29']);
    expect(result(C25_5, null, informed)).toEqual([null, '2027-03-01']);
  });

  it('não devolve mudança para linha que já está certa', () => {
    const input = row('2026-11-29', '2027-01-05', { billingMonth: date('2027-01-01') });

    expect(planCardRecalculation({ previous: C25_5, cycle: C25_5, rows: [input] })).toEqual([]);
  });
});

describe('mês ajustado à mão', () => {
  const locked = { billingMonth: date('2026-10-01'), billingMonthLockedAt: date('2026-12-01') };

  it('ao trocar o ciclo, o vencimento acompanha e o mês escolhido fica', () => {
    const [change] = planCardRecalculation({ previous: C25_5, cycle: C10_17, rows: [row('2026-11-28', '2027-01-05', locked)] });

    expect(change.to).toEqual({ billingDate: date('2026-12-17'), billingMonth: locked.billingMonth });
  });

  it('grava só o vencimento da linha marcada, e o mês só nas demais', async () => {
    const stored = (id: string, over = {}) => ({ ...row('2026-11-29', '2026-11-29', { id }), ...over, bill: null, recurring: null });
    const db = { transaction: { findMany: jest.fn().mockResolvedValue([stored('livre'), stored('marcada', locked)]), updateMany: jest.fn() } };

    await recalculateCardBilling(db as any, { userId: 'user-1', accountId: 'acc-1', previous: null, cycle: C25_5 });

    expect(db.transaction.updateMany.mock.calls.map(([args]) => args)).toEqual([
      {
        where: { id: { in: ['livre'] }, userId: 'user-1', accountId: 'acc-1', billingMonthLockedAt: null },
        data: { billingDate: date('2027-01-05'), billingMonth: date('2027-01-01') },
      },
      {
        where: { id: { in: ['marcada'] }, userId: 'user-1', accountId: 'acc-1', billingMonthLockedAt: { not: null } },
        data: { billingDate: date('2027-01-05') },
      },
    ]);
  });
});
