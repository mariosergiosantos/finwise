import type { Prisma } from '@prisma/client';
import { andCompetence, competenceMonthOf, competenceWhere } from './competence-month';
import { transactionScopeWhere } from './data-scope';

type Row = {
  userId: string;
  billingMonth: Date | null;
  transactionDate: Date;
  account?: { sharedWithFamily: boolean };
};

const date = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);

const row = (transactionDate: string, billingMonth: string | null = null, extra: Partial<Row> = {}): Row => ({
  userId: 'me',
  transactionDate: date(transactionDate),
  billingMonth: billingMonth ? date(billingMonth) : null,
  ...extra,
});

/** Avalia em memória o subconjunto de `where` do Prisma que estes filtros usam: o teste olha linhas, não o formato. */
function matches(where: any, record: any): boolean {
  return Object.entries(where).every(([key, condition]: [string, any]) => {
    if (key === 'AND') return ([] as any[]).concat(condition).every((item) => matches(item, record));
    if (key === 'OR') return condition.some((item: any) => matches(item, record));
    const value = record?.[key];
    if (condition === null || typeof condition !== 'object') return value === condition;
    if ('in' in condition) return condition.in.includes(value);
    if ('gte' in condition || 'lte' in condition || 'lt' in condition) {
      if (!value) return false;
      return (
        (!condition.gte || value >= condition.gte) &&
        (!condition.lte || value <= condition.lte) &&
        (!condition.lt || value < condition.lt)
      );
    }
    return matches(condition, value);
  });
}

const NOVEMBER = { gte: date('2026-11-01'), lte: date('2026-11-30T23:59:59.999Z') };
const DECEMBER = { gte: date('2026-12-01'), lte: date('2026-12-31T23:59:59.999Z') };

describe('competenceWhere', () => {
  it('com billing_month, vale o mês da fatura e não o da compra', () => {
    const purchase = row('2026-11-29', '2026-12-01');

    expect(matches(competenceWhere(DECEMBER), purchase)).toBe(true);
    expect(matches(competenceWhere(NOVEMBER), purchase)).toBe(false);
  });

  it('sem billing_month, vale a data da compra, até o último instante do mês', () => {
    const purchase = row('2026-11-30T23:59:00.000Z');

    expect(matches(competenceWhere(NOVEMBER), purchase)).toBe(true);
    expect(matches(competenceWhere(DECEMBER), purchase)).toBe(false);
  });

  it('atravessa a virada do ano', () => {
    const january = { gte: date('2027-01-01'), lte: date('2027-01-31T23:59:59.999Z') };
    const purchase = row('2026-12-28', '2027-01-01');

    expect(matches(competenceWhere(january), purchase)).toBe(true);
    expect(matches(competenceWhere(DECEMBER), purchase)).toBe(false);
  });

  it('aceita vários meses, com o limite superior exclusivo', () => {
    const range = { gte: date('2026-11-01'), lt: date('2027-02-01') };
    const inside = [row('2026-10-28', '2026-11-01'), row('2026-12-15'), row('2027-01-31T22:00:00.000Z')];
    const outside = [row('2026-10-31'), row('2027-01-29', '2027-02-01')];

    expect(inside.map((item) => matches(competenceWhere(range), item))).toEqual([true, true, true]);
    expect(outside.map((item) => matches(competenceWhere(range), item))).toEqual([false, false]);
  });

  it.each([
    ['começo no meio do mês', { gte: date('2026-11-15'), lte: NOVEMBER.lte }],
    ['fim no meio do mês', { gte: NOVEMBER.gte, lte: date('2026-11-15T23:59:59.999Z') }],
    ['fim no último dia à meia-noite', { gte: NOVEMBER.gte, lte: date('2026-11-30') }],
    ['fim exclusivo fora do dia 1', { gte: NOVEMBER.gte, lt: date('2026-11-30') }],
    ['fim antes do começo', { gte: DECEMBER.gte, lte: NOVEMBER.lte }],
    ['sem fim', { gte: NOVEMBER.gte }],
  ])('recusa faixa que não é de meses inteiros: %s', (_name, range) => {
    expect(() => competenceWhere(range)).toThrow('meses inteiros');
  });
});

describe('andCompetence', () => {
  const family = transactionScopeWhere({ mode: 'family', requesterId: 'me', includeOwn: true, sharedOwnerIds: ['ana'] } as never);

  it('mantém a restrição de usuário do escopo familiar', () => {
    const where = andCompetence(family, DECEMBER);
    const shared = { userId: 'ana', account: { sharedWithFamily: true } };

    expect(matches(where, row('2026-11-29', '2026-12-01'))).toBe(true);
    expect(matches(where, row('2026-11-29', '2026-12-01', shared))).toBe(true);
    expect(matches(where, row('2026-11-29', '2026-12-01', { userId: 'ana', account: { sharedWithFamily: false } }))).toBe(false);
    expect(matches(where, row('2026-12-10', null, { userId: 'stranger', account: { sharedWithFamily: true } }))).toBe(false);
    expect(matches(where, row('2026-11-10'))).toBe(false);
  });

  it.each([
    ['uma lista', [{ userId: 'me' }]],
    ['um objeto', { userId: 'me' }],
  ])('preserva o AND que o where já tinha como %s, sem alterar o original', (_name, and) => {
    const original = { AND: and } as Prisma.TransactionWhereInput;
    const snapshot = JSON.stringify(original);

    const where = andCompetence(original, DECEMBER);

    expect(matches(where, row('2026-12-10'))).toBe(true);
    expect(matches(where, row('2026-12-10', null, { userId: 'stranger' }))).toBe(false);
    expect(matches(where, row('2026-11-10'))).toBe(false);
    expect(JSON.stringify(original)).toBe(snapshot);
  });
});

describe('competenceMonthOf', () => {
  it('usa o mês da fatura quando há', () => {
    expect(competenceMonthOf(row('2026-12-28', '2027-01-01'))).toBe('2027-01');
  });

  it('sem mês da fatura, usa o da compra, sem passar por fuso', () => {
    expect(competenceMonthOf(row('2026-11-30T23:59:00.000Z'))).toBe('2026-11');
    expect(competenceMonthOf(row('2026-12-01'))).toBe('2026-12');
  });
});
