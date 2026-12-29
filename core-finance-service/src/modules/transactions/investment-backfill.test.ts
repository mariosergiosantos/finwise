import { planInvestmentInclusion, type InvestmentBackfillRow } from './investment-backfill';

const categories = [
  { id: 'receitas', name: 'Receitas', parent_id: null },
  { id: 'resgate', name: 'Resgate de investimento', parent_id: 'receitas' },
  { id: 'financeiro', name: 'Financeiro', parent_id: null },
  { id: 'investimentos', name: 'Investimentos', parent_id: 'financeiro' },
];

const row = (overrides: Partial<InvestmentBackfillRow> = {}): InvestmentBackfillRow => ({
  id: 't1',
  description: 'Saída APLICACAO COFRINHOS',
  type: 'expense',
  exclusionReason: null,
  transferGroupId: null,
  pairedTransactionId: null,
  investmentMovementId: null,
  accountType: 'checking',
  externalId: 'ext-1',
  categoryLockedAt: null,
  categorySource: null,
  ...overrides,
});

const bank = (categoryId: string, extra: Record<string, string> = {}): Parameters<typeof planInvestmentInclusion>[1] =>
  new Map([['ext-1', { id: 'ext-1', date: '2026-11-01', amount: -10, type: 'DEBIT', description: 'x', categoryId, ...extra } as never]]);

const plan = (r: InvestmentBackfillRow, b: Parameters<typeof planInvestmentInclusion>[1] = bank('03000000')) => planInvestmentInclusion([r], b, categories);

describe('planInvestmentInclusion', () => {
  const investimentos = { categoryId: 'financeiro', subCategoryId: 'investimentos' };

  it.each([null, 'investment'] as const)('inclui o que a Pluggy marca como investimento (motivo %s)', (exclusionReason) => {
    expect(plan(row({ exclusionReason }))).toEqual([{ id: 't1', category: investimentos }]);
  });

  it('mantem a categoria que a pessoa ou uma regra escolheu', () => {
    expect(plan(row({ categoryLockedAt: new Date() }))).toEqual([{ id: 't1', category: null }]);
    expect(plan(row({ categorySource: 'rule' }))).toEqual([{ id: 't1', category: null }]);
  });

  it.each([
    ['exclusao manual', { exclusionReason: 'manual' as const }],
    ['transferencia propria', { exclusionReason: 'own_transfer' as const }],
    ['ponta de transferencia', { transferGroupId: 'g' }],
    ['par detectado', { pairedTransactionId: 'p' }],
  ])('nao mexe em %s', (_name, overrides) => {
    expect(plan(row(overrides))).toEqual([]);
  });

  it('nao mexe no que o banco diz que nao e investimento ou continua fora por outro motivo', () => {
    expect(plan(row(), bank('05080000'))).toEqual([]);
    expect(plan(row(), bank('03000000', { operationType: 'PAGAMENTO_FATURA' }))).toEqual([]);
  });

  it('sem o lancamento na Pluggy so vale o motivo investment', () => {
    expect(plan(row(), new Map())).toEqual([]);
    expect(plan(row({ exclusionReason: 'investment' }), new Map())).toEqual([{ id: 't1', category: investimentos }]);
  });

  it('a aplicação automática continua fora, mesmo sem o lançamento na Pluggy', () => {
    const sweep = row({ description: 'APLIC.INVEST FACIL - DOCTO: 1', exclusionReason: 'investment' });
    expect(plan(sweep, new Map())).toEqual([]);
  });

  it('inclui a ponta de um movimento de posicao na conta comum, nunca a do caixa da corretora', () => {
    const leg = row({ investmentMovementId: 'm', transferGroupId: 'g', exclusionReason: 'investment', externalId: null, type: 'income' });
    expect(plan(leg)).toEqual([{ id: 't1', category: { categoryId: 'receitas', subCategoryId: 'resgate' } }]);
    expect(plan({ ...leg, accountType: 'investment' })).toEqual([]);
  });
});
