import { MAX_PERIOD_MONTHS, previousPeriod, resolvePeriod } from './ai-tools.period';

// 15/11/2026 (UTC)
const now = new Date(Date.UTC(2026, 10, 15, 12, 0, 0));

describe('resolvePeriod', () => {
  it.each([
    ['current_month', '2026-11-01', '2026-11-30', 1],
    ['last_month', '2026-10-01', '2026-10-31', 1],
    ['last_3_months', '2026-09-01', '2026-11-30', 3],
    ['last_6_months', '2026-06-01', '2026-11-30', 6],
    ['last_12_months', '2025-12-01', '2026-11-30', 12],
    ['year_to_date', '2026-01-01', '2026-11-30', 11],
  ] as const)('%s cobre meses fechados incluindo o corrente', (period, from, to, months) => {
    const resolved = resolvePeriod({ period }, now);
    expect(resolved).toMatchObject({ fromDate: from, toDate: to, months, monthAligned: true });
  });

  it('usa current_month por padrão e atravessa a virada do ano', () => {
    expect(resolvePeriod({}, now).fromDate).toBe('2026-11-01');
    const january = new Date(Date.UTC(2027, 0, 10));
    expect(resolvePeriod({ period: 'last_month' }, january)).toMatchObject({ fromDate: '2026-12-01', toDate: '2026-12-31' });
    expect(resolvePeriod({ period: 'last_3_months' }, january)).toMatchObject({ fromDate: '2026-11-01', toDate: '2027-01-31' });
  });

  it('o fim do período é inclusive até 23:59:59.999', () => {
    const { to } = resolvePeriod({ period: 'current_month' }, now);
    expect(to.toISOString()).toBe('2026-11-30T23:59:59.999Z');
  });

  it('custom usa as datas informadas (fim inclusive) e não é alinhado a meses', () => {
    const resolved = resolvePeriod({ period: 'custom', from: '2026-03-10', to: '2026-04-20' }, now);
    expect(resolved).toMatchObject({ fromDate: '2026-03-10', toDate: '2026-04-20', monthAligned: false });
    expect(resolved.to.toISOString()).toBe('2026-04-20T23:59:59.999Z');
  });

  it('custom exige from/to válidos, em ordem e dentro do teto', () => {
    expect(() => resolvePeriod({ period: 'custom' }, now)).toThrow('exige');
    expect(() => resolvePeriod({ period: 'custom', from: '2026-03-10' }, now)).toThrow('exige');
    expect(() => resolvePeriod({ period: 'custom', from: '10/03/2026', to: '2026-04-01' }, now)).toThrow('Data inválida');
    expect(() => resolvePeriod({ period: 'custom', from: '2026-02-31', to: '2026-04-01' }, now)).toThrow('Data inválida');
    expect(() => resolvePeriod({ period: 'custom', from: '2026-05-01', to: '2026-04-01' }, now)).toThrow('posterior');
    expect(() => resolvePeriod({ period: 'custom', from: '2020-01-01', to: '2026-01-01' }, now)).toThrow(`${MAX_PERIOD_MONTHS} meses`);

    try {
      resolvePeriod({ period: 'custom' }, now);
    } catch (error) {
      expect((error as { statusCode: number }).statusCode).toBe(400);
    }
  });

  it('datas sem período viram intervalo exato (o modelo esqueceu o "custom")', () => {
    // Bug do chat: from/to sem period caiam no padrão current_month e "julho a outubro" virava novembro.
    expect(resolvePeriod({ from: '2026-07-01', to: '2026-10-31' }, now)).toMatchObject({
      fromDate: '2026-07-01',
      toDate: '2026-10-31',
      months: 4,
      monthAligned: true,
    });
    expect(() => resolvePeriod({ from: '2026-07-01' }, now)).toThrow('exige');
  });

  it('recusa datas junto de um período nomeado, em vez de ignorá-las', () => {
    expect(() => resolvePeriod({ period: 'current_month', from: '2026-07-01', to: '2026-10-31' }, now)).toThrow('custom');
    expect(() => resolvePeriod({ period: 'last_6_months', to: '2026-10-31' }, now)).toThrow('custom');

    try {
      resolvePeriod({ period: 'last_month', from: '2026-07-01' }, now);
    } catch (error) {
      expect((error as { statusCode: number }).statusCode).toBe(400);
    }
  });

  it('usa a data atual quando nenhuma é injetada', () => {
    expect(resolvePeriod({ period: 'current_month' }).months).toBe(1);
  });
});

describe('previousPeriod', () => {
  it('períodos de meses fechados voltam o mesmo número de meses', () => {
    expect(previousPeriod(resolvePeriod({ period: 'last_3_months' }, now))).toMatchObject({
      fromDate: '2026-06-01',
      toDate: '2026-08-31',
      months: 3,
      monthAligned: true,
    });
    expect(previousPeriod(resolvePeriod({ period: 'current_month' }, now))).toMatchObject({ fromDate: '2026-10-01', toDate: '2026-10-31' });
  });

  it('períodos livres voltam a mesma duração em dias', () => {
    const prev = previousPeriod(resolvePeriod({ period: 'custom', from: '2026-03-11', to: '2026-03-20' }, now));
    expect(prev).toMatchObject({ fromDate: '2026-03-01', toDate: '2026-03-10', monthAligned: false });
  });
});
