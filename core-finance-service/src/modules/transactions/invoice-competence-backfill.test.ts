import {
  formatInvoiceCompetenceReport,
  INVOICE_BACKFILL_HELP,
  parseInvoiceCompetenceArgs,
  parseInvoiceCompetenceUndoFile,
  planInvoiceCompetenceBackfill,
  type InvoiceCompetenceRow,
} from './invoice-competence-backfill';

const row = (overrides: Partial<InvoiceCompetenceRow> = {}): InvoiceCompetenceRow => ({
  id: 'tx-1',
  description: 'MERCADO X',
  accountId: 'acc-1',
  transactionDate: '2026-11-29',
  billingDate: '2026-11-29',
  closingDay: 10,
  dueDay: 17,
  ...overrides,
});

describe('planInvoiceCompetenceBackfill', () => {
  it('leva a compra depois do fechamento para o vencimento do mes seguinte', () => {
    const plan = planInvoiceCompetenceBackfill([row()]);

    expect(plan.changes).toEqual([
      {
        id: 'tx-1',
        description: 'MERCADO X',
        accountId: 'acc-1',
        from: { billingDate: '2026-11-29' },
        to: { billingDate: '2026-12-17' },
      },
    ]);
    expect(plan.unchanged).toBe(0);
    expect(plan.byMonthBefore).toEqual({ '2026-11': 1 });
    expect(plan.byMonthAfter).toEqual({ '2026-12': 1 });
  });

  it('grava o vencimento tambem para a compra antes do fechamento (billing_date deixa de ser a data da compra)', () => {
    const plan = planInvoiceCompetenceBackfill([row({ transactionDate: '2026-11-05', billingDate: '2026-11-05' })]);

    expect(plan.changes[0].to.billingDate).toBe('2026-11-17');
    expect(plan.byMonthBefore).toEqual({ '2026-11': 1 });
    expect(plan.byMonthAfter).toEqual({ '2026-11': 1 });
  });

  it('nao mexe no que ja esta no vencimento certo', () => {
    const plan = planInvoiceCompetenceBackfill([row({ billingDate: '2026-12-17' })]);

    expect(plan.changes).toEqual([]);
    expect(plan.unchanged).toBe(1);
    expect(plan.byMonthBefore).toEqual({ '2026-12': 1 });
    expect(plan.byMonthAfter).toEqual({ '2026-12': 1 });
  });

  it('mantem o total geral e conta cada mes antes e depois', () => {
    const plan = planInvoiceCompetenceBackfill([
      row({ id: 'a' }),
      row({ id: 'b', transactionDate: '2026-11-03', billingDate: '2026-11-03' }),
      row({ id: 'c', transactionDate: '2026-11-15', billingDate: '2026-12-17' }),
    ]);

    const totalBefore = Object.values(plan.byMonthBefore).reduce((sum, n) => sum + n, 0);
    const totalAfter = Object.values(plan.byMonthAfter).reduce((sum, n) => sum + n, 0);
    expect(totalBefore).toBe(3);
    expect(totalAfter).toBe(3);
    expect(plan.byMonthBefore).toEqual({ '2026-11': 2, '2026-12': 1 });
    expect(plan.byMonthAfter).toEqual({ '2026-11': 1, '2026-12': 2 });
    expect(plan.changes.map((change) => change.id)).toEqual(['a', 'b']);
  });

  it('usa o vencimento do proprio mes quando dueDay vem depois do fechamento', () => {
    const plan = planInvoiceCompetenceBackfill([
      row({ transactionDate: '2026-11-01', billingDate: '2026-11-01', closingDay: 5, dueDay: 10 }),
    ]);

    expect(plan.changes[0].to.billingDate).toBe('2026-11-10');
  });

  it('vira o ano na fatura de janeiro', () => {
    const plan = planInvoiceCompetenceBackfill([row({ transactionDate: '2026-12-29', billingDate: '2026-12-29' })]);

    expect(plan.changes[0].to.billingDate).toBe('2027-01-17');
  });
});

describe('parseInvoiceCompetenceArgs', () => {
  it('sem argumentos e dry-run geral', () => {
    expect(parseInvoiceCompetenceArgs([])).toEqual({ apply: false });
  });

  it('aceita --user e --apply em qualquer ordem', () => {
    expect(parseInvoiceCompetenceArgs(['--apply', '--user', 'u-1'])).toEqual({ userId: 'u-1', apply: true });
  });

  it('aceita --undo', () => {
    expect(parseInvoiceCompetenceArgs(['--undo', 'backfill.json'])).toEqual({ apply: false, undoFile: 'backfill.json' });
  });

  it('exige valor para --user e --undo', () => {
    expect(() => parseInvoiceCompetenceArgs(['--user'])).toThrow('--user exige o id do usuario');
    expect(() => parseInvoiceCompetenceArgs(['--undo'])).toThrow('--undo exige o caminho');
    expect(() => parseInvoiceCompetenceArgs(['--user', '--apply'])).toThrow('--user exige');
  });

  it('recusa argumento desconhecido', () => {
    expect(() => parseInvoiceCompetenceArgs(['--force'])).toThrow('Argumento desconhecido: --force');
  });

  it('recusa --undo junto com --apply ou --user', () => {
    expect(() => parseInvoiceCompetenceArgs(['--undo', 'a.json', '--apply'])).toThrow('--undo');
    expect(() => parseInvoiceCompetenceArgs(['--undo', 'a.json', '--user', 'u-1'])).toThrow('--undo');
  });
});

describe('parseInvoiceCompetenceUndoFile', () => {
  it('le as changes geradas pelo --apply', () => {
    const parsed = parseInvoiceCompetenceUndoFile(
      JSON.stringify({
        version: 1,
        changes: [{ id: 'tx-1', description: 'X', accountId: 'acc-1', from: { billingDate: '2026-11-29' }, to: { billingDate: '2026-12-17' } }],
      }),
    );

    expect(parsed.changes).toHaveLength(1);
    expect(parsed.changes[0].from.billingDate).toBe('2026-11-29');
  });

  it('recusa JSON invalido, arquivo sem changes e linha incompleta', () => {
    expect(() => parseInvoiceCompetenceUndoFile('{')).toThrow('nao e JSON valido');
    expect(() => parseInvoiceCompetenceUndoFile('{}')).toThrow('sem a lista changes');
    expect(() => parseInvoiceCompetenceUndoFile('{"changes":[{"id":"tx-1","from":{},"to":{"billingDate":"2026-12-17"}}]}')).toThrow('linha');
  });
});

describe('formatInvoiceCompetenceReport', () => {
  it('mostra o total, os meses antes/depois e que e dry-run', () => {
    const plan = planInvoiceCompetenceBackfill([row(), row({ id: 'tx-2', billingDate: '2026-12-17' })]);
    const text = formatInvoiceCompetenceReport(plan, { apply: false });

    expect(text).toContain('dry-run');
    expect(text).toContain('linhas analisadas: 2');
    expect(text).toContain('a corrigir agora: 1');
    expect(text).toContain('ja certas: 1');
    expect(text).toContain('2026-11: 1 -> 0');
    expect(text).toContain('2026-12: 1 -> 2');
    expect(text).toContain('2026-11-29 -> 2026-12-17');
  });

  it('avisa quantas linhas foram aplicadas', () => {
    expect(formatInvoiceCompetenceReport(planInvoiceCompetenceBackfill([]), { apply: true })).toContain('Aplicado');
  });
});

describe('INVOICE_BACKFILL_HELP', () => {
  it('documenta dry-run, apply, --user e --undo', () => {
    expect(INVOICE_BACKFILL_HELP).toContain('--apply');
    expect(INVOICE_BACKFILL_HELP).toContain('--user');
    expect(INVOICE_BACKFILL_HELP).toContain('--undo');
  });
});
