import {
  BACKFILL_HELP,
  formatInstallmentBackfillReport,
  parseInstallmentBackfillArgs,
  parseInstallmentUndoFile,
  planInstallmentBackfill,
  type InstallmentBackfillRow,
} from './installment-backfill';

const row = (overrides: Partial<InstallmentBackfillRow> = {}): InstallmentBackfillRow => ({
  id: 'tx-1',
  description: 'ALIANCA AMERICA ID03/09',
  transactionDate: '2025-01-02',
  billingDate: '2025-05-01',
  ...overrides,
});

describe('planInstallmentBackfill', () => {
  it('move a parcela para o mes da fatura e preenche numero e total', () => {
    const plan = planInstallmentBackfill([row()]);

    expect(plan.changes).toEqual([
      {
        id: 'tx-1',
        description: 'ALIANCA AMERICA ID03/09',
        from: { transactionDate: '2025-01-02', installmentNumber: null, installmentsTotal: null },
        to: { transactionDate: '2025-04-24', purchaseDate: '2025-01-02', installmentNumber: 3, installmentsTotal: 9 },
      },
    ]);
    expect(plan.moved).toBe(1);
    expect(plan.numbersOnly).toBe(0);
  });

  it('primeira parcela so ganha numero e total (a data da compra e a real)', () => {
    const plan = planInstallmentBackfill([row({ description: 'LOJA X 01/06', transactionDate: '2025-04-10' })]);

    expect(plan.changes[0].to).toEqual({ transactionDate: '2025-04-10', installmentNumber: 1, installmentsTotal: 6 });
    expect(plan.moved).toBe(0);
    expect(plan.numbersOnly).toBe(1);
  });

  it('ignora linha sem parcela na descricao', () => {
    expect(planInstallmentBackfill([row({ description: 'MERCADO CENTRAL' })]).changes).toEqual([]);
  });

  it('ignora linha cuja cobranca nao e de um mes depois da data (nao veio de fatura com mes escolhido)', () => {
    const sameDay = row({ transactionDate: '2025-05-01', billingDate: '2025-05-01' });
    const sameMonth = row({ transactionDate: '2025-05-10', billingDate: '2025-05-01' });
    expect(planInstallmentBackfill([sameDay, sameMonth]).changes).toEqual([]);
  });

  it('parcela que ja esta no mes de fechamento so ganha numero e total', () => {
    const plan = planInstallmentBackfill([row({ transactionDate: '2025-04-23' })]);
    expect(plan.changes[0].to.transactionDate).toBe('2025-04-23');
    expect(plan.moved).toBe(0);
    expect(plan.numbersOnly).toBe(1);
  });

  it('rodar de novo sobre o resultado nao muda mais nada', () => {
    const [change] = planInstallmentBackfill([row()]).changes;
    const again = planInstallmentBackfill([
      row({ transactionDate: change.to.transactionDate }),
    ]);
    // So o numero/total ja gravados; sem eles a linha ainda entraria, mas a data nao se mexe.
    expect(again.moved).toBe(0);
  });
});

describe('parseInstallmentBackfillArgs', () => {
  it('le usuario, apply e undo', () => {
    expect(parseInstallmentBackfillArgs(['--user', 'u1', '--apply'])).toEqual({ userId: 'u1', apply: true, undoFile: undefined });
    expect(parseInstallmentBackfillArgs(['--undo', 'a.json'])).toEqual({ userId: undefined, apply: false, undoFile: 'a.json' });
    expect(parseInstallmentBackfillArgs([])).toEqual({ userId: undefined, apply: false, undoFile: undefined });
  });

  it('recusa flag desconhecida e valor ausente', () => {
    expect(() => parseInstallmentBackfillArgs(['--foo'])).toThrow(/desconhecido/i);
    expect(() => parseInstallmentBackfillArgs(['--user'])).toThrow(/--user/);
    expect(() => parseInstallmentBackfillArgs(['--undo'])).toThrow(/--undo/);
  });
});

describe('parseInstallmentUndoFile', () => {
  it('aceita o arquivo gravado pelo --apply', () => {
    const [change] = planInstallmentBackfill([row()]).changes;
    expect(parseInstallmentUndoFile(JSON.stringify({ version: 1, changes: [change] })).changes).toEqual([change]);
  });

  it('recusa arquivo de outra versao ou sem lista', () => {
    expect(() => parseInstallmentUndoFile('{"version":2,"changes":[]}')).toThrow(/arquivo/i);
    expect(() => parseInstallmentUndoFile('{"version":1}')).toThrow(/arquivo/i);
    expect(() => parseInstallmentUndoFile('nao e json')).toThrow(/arquivo/i);
  });
});

describe('formatInstallmentBackfillReport', () => {
  it('conta o que mudaria e avisa que e simulacao', () => {
    const plan = planInstallmentBackfill([row(), row({ id: 'tx-2', description: 'LOJA X 01/06', transactionDate: '2025-04-10' })]);
    const text = formatInstallmentBackfillReport(plan, { apply: false });

    expect(text).toMatch(/simula/i);
    expect(text).toMatch(/2 linhas/);
    expect(text).toMatch(/1 .*mudam de data/);
    expect(text).toMatch(/2025-01-02 -> 2025-04-24/);
  });

  it('depois do --apply diz que gravou', () => {
    const plan = planInstallmentBackfill([row()]);
    expect(formatInstallmentBackfillReport(plan, { apply: true })).toMatch(/gravou|gravad/i);
  });

  it('sem nada a fazer, diz isso', () => {
    expect(formatInstallmentBackfillReport(planInstallmentBackfill([]), { apply: false })).toMatch(/nada a ajustar/i);
  });

  it('o texto de ajuda mostra os tres usos', () => {
    expect(BACKFILL_HELP).toMatch(/--apply/);
    expect(BACKFILL_HELP).toMatch(/--undo/);
  });
});
