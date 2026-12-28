import { detectRecurrences, upcomingDates, type HistoryRow } from './recurrence-detector';

let seq = 0;
const row = (date: string, over: Partial<HistoryRow> = {}): HistoryRow => ({
  id: `t${(seq += 1)}`, accountId: 'a1', type: 'income', description: 'SALARIO EMPRESA X', cents: 500000, date, ...over,
});
const TODAY = '2026-12-28';
const salary = (over: Partial<HistoryRow> = {}) => ['2026-10-05', '2026-11-06', '2026-12-05'].map((date) => row(date, over));

describe('detectRecurrences', () => {
  it('três meses seguidos viram série, com dia e valor medianos e a descrição mais recente', () => {
    const rows = salary();
    rows[2] = { ...rows[2], cents: 550000, description: 'Salário Empresa X 12/2026' };
    expect(detectRecurrences(rows, TODAY)).toEqual([{
      key: 'detected:a1:income:salario empresa x', accountId: 'a1', type: 'income', description: 'Salário Empresa X 12/2026',
      cents: 500000, dayOfMonth: 5, lastDate: '2026-12-05', remaining: null, rowIds: rows.map((item) => item.id).reverse(),
    }]);
  });

  it('ainda não caiu neste mês: vale até o anterior', () => {
    const rows = ['2026-09-29', '2026-10-29', '2026-11-29'].map((date) => row(date));
    expect(detectRecurrences(rows, TODAY)[0]).toMatchObject({ lastDate: '2026-11-29', dayOfMonth: 29 });
  });

  it.each([
    ['só dois meses', salary().slice(1)],
    ['mês pulado', [row('2026-09-05'), row('2026-11-05'), row('2026-12-05')]],
    ['parou há dois meses', [row('2026-08-05'), row('2026-09-05'), row('2026-10-05')]],
    ['compra frequente', ['2026-10', '2026-11', '2026-12'].flatMap((month) => ['02', '08', '14', '20'].map((date) => row(`${month}-${date}`, { type: 'expense', cents: 5000 })))],
    ['valor muda mais de 20%', [...salary().slice(0, 2), row('2026-12-05', { cents: 650000 })]],
    ['contas diferentes', [...salary().slice(0, 2), row('2026-12-05', { accountId: 'a2' })]],
    ['sem estabelecimento no texto', salary({ description: '12/11' })],
    ['valor zerado por estorno', salary({ cents: 0 })],
  ])('não é recorrência: %s', (_name, rows) => {
    expect(detectRecurrences(rows, TODAY)).toEqual([]);
  });

  it('13º com o mesmo texto não apaga o salário', () => {
    const bonus = row('2026-12-18', { cents: 250000 });
    const [found, ...others] = detectRecurrences([...salary(), bonus], TODAY);
    expect(others).toEqual([]);
    expect(found).toMatchObject({ cents: 500000, dayOfMonth: 5, lastDate: '2026-12-05' });
    expect(found.rowIds).not.toContain(bonus.id);
  });

  it('adiantamento e saldo com o mesmo texto são duas séries, com chaves pela ordem do dia', () => {
    const rows = ['2026-10', '2026-11', '2026-12'].flatMap((month) => [row(`${month}-05`, { cents: 300000 }), row(`${month}-20`, { cents: 200000 })]);
    expect(detectRecurrences(rows, TODAY).map(({ key, dayOfMonth, cents }) => [key, dayOfMonth, cents])).toEqual([
      ['detected:a1:income:salario empresa x:1', 5, 300000], ['detected:a1:income:salario empresa x:2', 20, 200000],
    ]);
  });

  it('fim de semana que empurra o débito para o mês seguinte não quebra a série', () => {
    const rows = ['2026-09-30', '2026-11-02', '2026-11-30'].map((date) => row(date, { type: 'expense' }));
    expect(detectRecurrences(rows, TODAY)).toHaveLength(1);
  });

  it('reajuste: valem os meses com o valor novo', () => {
    const old = ['2026-06-05', '2026-07-05', '2026-08-05', '2026-09-05'].map((date) => row(date, { cents: 300000 }));
    expect(detectRecurrences([...old, ...salary({ cents: 400000 })], TODAY)[0]).toMatchObject({ cents: 400000 });
  });

  it('nome do mês no texto não separa a série', () => {
    const rows = [['2026-10-10', 'OUT'], ['2026-11-10', 'NOV'], ['2026-12-10', 'DEZ']].map(([date, month]) => row(date, { description: `MENSALIDADE ${month}/26` }));
    expect(detectRecurrences(rows, TODAY)).toHaveLength(1);
  });

  it('parcelas contadas no texto acabam', () => {
    const rows = [['2026-10-10', 9], ['2026-11-10', 10], ['2026-12-10', 11]].map(([date, number]) => row(String(date), { description: `CONSORCIO ${number}/12` }));
    const [found] = detectRecurrences(rows, TODAY);
    expect(found.remaining).toBe(1);
    expect(upcomingDates(found, TODAY, '2027-03-28')).toEqual(['2027-01-10']);
  });

  it('a vez já lançada com data futura não se repete', () => {
    const [found] = detectRecurrences([...salary(), row('2027-01-05')], TODAY);
    expect(upcomingDates(found, TODAY, '2027-02-10')).toEqual(['2027-02-05']);
  });

  it('tolerância maior aceita valor que varia', () => {
    const rows = [120000, 180000, 240000].map((cents, index) => row(`2026-${10 + index}-10`, { cents }));
    expect(detectRecurrences(rows, TODAY)).toEqual([]);
    expect(detectRecurrences(rows, TODAY, { amountTolerance: 0.6 })).toHaveLength(1);
  });
});

describe('upcomingDates', () => {
  it('não repete o mês em que já caiu e ajusta o dia 31', () => {
    expect(upcomingDates({ dayOfMonth: 31, lastDate: '2026-12-31', remaining: null }, TODAY, '2027-03-31')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('atrasado há poucos dias conta para hoje; há mais tempo, pula o mês', () => {
    expect(upcomingDates({ dayOfMonth: 24, lastDate: '2026-11-24', remaining: null }, TODAY, '2027-01-10')).toEqual([TODAY]);
    expect(upcomingDates({ dayOfMonth: 20, lastDate: '2026-11-20', remaining: null }, TODAY, '2027-01-25')).toEqual(['2027-01-20']);
  });

  it('para no fim do período', () => {
    expect(upcomingDates({ dayOfMonth: 5, lastDate: '2026-12-05', remaining: null }, TODAY, '2027-01-04')).toEqual([]);
  });
});
