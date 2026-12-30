import type { DetectionReport, ReportItem } from './transfer-detection.service';
import { classifyExclusionReason, formatReport, parseBackfillArgs } from './backfill-report';

const item = (over: Partial<ReportItem> = {}): ReportItem => ({
  id: 'tx-1',
  date: '2026-11-05',
  amount: 1234.5,
  description: 'PIX ENVIADO',
  accountName: 'Conta Corrente XP',
  ...over,
});

const emptyReport = (over: Partial<DetectionReport> = {}): DetectionReport => ({
  applied: false,
  autoPairs: [],
  suggestedPairs: [],
  selfPix: [],
  discardedCardPurchases: [],
  changedTransactionIds: [],
  ...over,
});

describe('parseBackfillArgs', () => {
  it('assume dry-run quando nenhuma flag é passada', () => {
    expect(parseBackfillArgs([])).toEqual({ userId: null, apply: false, undoFile: null });
  });

  it('aceita --dry-run explícito com --user', () => {
    expect(parseBackfillArgs(['--dry-run', '--user', 'u1'])).toEqual({ userId: 'u1', apply: false, undoFile: null });
  });

  it('aceita --apply com --user', () => {
    expect(parseBackfillArgs(['--apply', '--user', 'u1'])).toEqual({ userId: 'u1', apply: true, undoFile: null });
  });

  it('recusa --apply sem --user', () => {
    expect(() => parseBackfillArgs(['--apply'])).toThrow('--apply exige --user');
  });

  it('recusa --user sem valor', () => {
    expect(() => parseBackfillArgs(['--user'])).toThrow('--user');
  });

  it('lê --undo <arquivo> com --user', () => {
    expect(parseBackfillArgs(['--undo', 'a.json', '--user', 'u1'])).toEqual({
      userId: 'u1',
      apply: false,
      undoFile: 'a.json',
    });
  });

  it('recusa --undo sem --user', () => {
    expect(() => parseBackfillArgs(['--undo', 'a.json'])).toThrow('--undo exige --user');
  });

  it('recusa --apply junto com --undo', () => {
    expect(() => parseBackfillArgs(['--apply', '--undo', 'a.json', '--user', 'u1'])).toThrow('não podem');
  });

  it('recusa argumento desconhecido', () => {
    expect(() => parseBackfillArgs(['--foo'])).toThrow('desconhecido');
  });
});

describe('formatReport', () => {
  const pair = {
    expense: item({ id: 'e', amount: 1000, description: 'PAGAMENTO FATURA CARTAO XP' }),
    income: item({ id: 'i', amount: 1000, description: 'Pagamento recebido' }),
    reason: 'bill_payment' as const,
    evidence: null,
  };

  it('mostra totais em R$ no formato pt-BR', () => {
    const out = formatReport(
      emptyReport({ autoPairs: [pair], selfPix: [item({ amount: 2500.75 })] }),
    );
    expect(out).toContain('R$');
    expect(out).toContain('1.000,00');
    expect(out).toContain('2.500,75');
  });

  it('aponta o lado que já estava fora dos totais', () => {
    const out = formatReport(emptyReport({ autoPairs: [{ ...pair, markId: 'e' }] }));
    expect(out).toMatch(/entrada: .*\(já fora dos totais\)/);
    expect(out).not.toMatch(/saída: .*\(já fora dos totais\)/);
  });

  it('identifica o modo dry-run e o aplicado', () => {
    expect(formatReport(emptyReport())).toContain('DRY-RUN');
    expect(formatReport(emptyReport({ applied: true }))).toContain('APLICADO');
  });

  it('trunca a descrição em 40 caracteres', () => {
    const long = 'X'.repeat(80);
    const out = formatReport(emptyReport({ selfPix: [item({ description: long })] }));
    expect(out).toContain('X'.repeat(40));
    expect(out).not.toContain('X'.repeat(41));
  });

  it('tem as quatro seções, mesmo vazias', () => {
    const out = formatReport(emptyReport());
    for (const title of ['Automáticos', 'Sugestões', 'PIX do titular', 'Descartados']) {
      expect(out).toContain(title);
    }
  });

  it('nunca imprime dados do titular', () => {
    const holder = 'MARIO SEGREDO DA SILVA';
    const out = formatReport(
      emptyReport({
        selfPix: [item({ description: 'PIX ENVIADO' })],
        autoPairs: [{ ...pair, evidence: null }],
      }),
    );
    expect(out).not.toContain(holder);
  });
});

describe('classifyExclusionReason', () => {
  const base = {
    transferGroupId: null,
    goalContributionId: null,
    description: 'Compra qualquer',
    type: 'expense' as const,
    accountType: 'checking' as const,
  };

  it('aporte em meta vence tudo', () => {
    expect(classifyExclusionReason({ ...base, goalContributionId: 'g', transferGroupId: 't' })).toBe('goal_contribution');
  });

  it('grupo de transferência vira own_transfer', () => {
    expect(classifyExclusionReason({ ...base, transferGroupId: 't' })).toBe('own_transfer');
  });

  it('"pagamento com saldo" vira bill_payment', () => {
    expect(classifyExclusionReason({ ...base, type: 'income', description: 'PAGAMENTO COM SALDO' })).toBe('bill_payment');
  });

  it('receita em cartão de crédito vira bill_payment', () => {
    expect(classifyExclusionReason({ ...base, type: 'income', accountType: 'credit_card' })).toBe('bill_payment');
  });

  it('despesa em cartão sem padrão fica sem motivo', () => {
    expect(classifyExclusionReason({ ...base, accountType: 'credit_card' })).toBeNull();
  });

  it('aplicação e resgate viram investment', () => {
    expect(classifyExclusionReason({ ...base, description: 'Aplicação CDB' })).toBe('investment');
    expect(classifyExclusionReason({ ...base, type: 'income', description: 'RESGATE FUNDO XP' })).toBe('investment');
  });

  it('o que não casa fica nulo', () => {
    expect(classifyExclusionReason(base)).toBeNull();
  });
});
