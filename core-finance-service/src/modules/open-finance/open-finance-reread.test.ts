jest.mock('../transfer-detection/transfer-detection.service', () => ({ transferDetectionService: { releasePartners: jest.fn() } }));
jest.mock('../../lib/prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
    account: { findMany: jest.fn() },
    category: { findMany: jest.fn() },
    creditCardBill: { findMany: jest.fn() },
    transaction: { findMany: jest.fn(), updateMany: jest.fn(), createMany: jest.fn(), deleteMany: jest.fn() },
  },
}));

import type { PluggyTransaction } from '../../lib/pluggy.client';
import { prisma } from '../../lib/prisma';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { buildFingerprint } from './open-finance.mappers';
import { applyReread, planReread, readHistory, undoReread, type LocalTransaction } from './open-finance-reread';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const USER = '11111111-1111-4111-8111-111111111111';

const bank = (over: Partial<PluggyTransaction> = {}): PluggyTransaction => ({
  id: 'b1', accountId: 'p-acc', description: 'Loja', amount: 20, date: '2026-10-10T00:00:00.000Z', type: 'DEBIT', status: 'POSTED', ...over,
});
const local = (over: Partial<LocalTransaction> = {}) => ({
  id: 'l1', userId: USER, accountId: 'acc', source: 'open_finance', externalId: 'b1', externalProviderId: null,
  fingerprint: buildFingerprint(bank()), description: 'Loja', amount: 20, offsetAmount: 0, type: 'expense',
  transactionDate: new Date('2026-10-10T00:00:00.000Z'), excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null,
  detectionLockedAt: null, categoryId: null, subCategoryId: null, categorySource: null, categoryLockedAt: null, ...over,
}) as unknown as LocalTransaction;

const categories = [
  { id: 'fin', name: 'Financeiro', parent_id: null }, { id: 'emp', name: 'Empréstimos/Parcelas', parent_id: 'fin' },
  { id: 'rec', name: 'Receitas', parent_id: null }, { id: 'div', name: 'Dividendos/Rendimentos', parent_id: 'rec' },
];

describe('planReread', () => {
  const plan = (rows: LocalTransaction[], transactions: PluggyTransaction[], isCard = true) => planReread({ isCard }, rows, transactions, categories);
  const EMPTY = { missing: [], changes: [], unseen: [], claimedIds: ['l1'] };

  it('nada a fazer quando o app já tem o que o banco manda', () => {
    expect(plan([local()], [bank()])).toEqual(EMPTY);
  });

  it('linha do banco que o app não tem', () => {
    const extra = bank({ id: 'b2', description: 'Clínica', amount: 1410 });
    expect(plan([local()], [bank(), extra])).toEqual({ ...EMPTY, missing: [extra] });
  });

  it('valor em dólar gravado como se fosse real é corrigido, mesmo que o banco tenha trocado o id', () => {
    const dollar = bank({ id: 'novo', currencyCode: 'USD', amountInAccountCurrency: 109.54 });
    expect(plan([local()], [dollar])).toEqual({ ...EMPTY, changes: [{ row: expect.objectContaining({ id: 'l1' }), data: { amount: 109.54 } }] });
  });

  it('o id do banco vale mais que a semelhança: linhas iguais não trocam de par', () => {
    const rows = [local({ id: 'l1', externalId: 'b1' }), local({ id: 'l2', externalId: 'b2' })];
    expect(plan(rows, [bank({ id: 'b3' }), bank({ id: 'b2' }), bank({ id: 'b1' })])).toEqual({ ...EMPTY, missing: [bank({ id: 'b3' })], claimedIds: ['l2', 'l1'] });
  });

  it('parcela do cartão excluída como pagamento de fatura volta a contar; escolha da pessoa e par detectado ficam', () => {
    const installment = bank({ category: 'Credit card payment', creditCardMetadata: { installmentNumber: 1, totalInstallments: 4 } });
    const excluded = (over: Partial<LocalTransaction> = {}) => local({ excludedFromTotals: true, exclusionReason: 'bill_payment', ...over });
    expect(plan([excluded()], [installment]).changes.map((c) => c.data)).toEqual([{ excludedFromTotals: false, exclusionReason: null }]);
    expect(plan([excluded({ exclusionReason: 'manual' })], [installment]).changes).toEqual([]);
    expect(plan([excluded({ pairedTransactionId: 'x' })], [installment]).changes).toEqual([]);
    expect(plan([excluded()], [installment], false).changes).toEqual([]);
  });

  it('juros de COE trocam de categoria só quando a atual veio do banco', () => {
    const interest = bank({ type: 'CREDIT', categoryId: '02000000', description: 'Pgto Juros XP | COE' });
    const row = (over: Partial<LocalTransaction> = {}) =>
      local({ type: 'income', categoryId: 'fin', subCategoryId: 'emp', categorySource: 'provider', ...over });
    expect(plan([row()], [interest]).changes.map((c) => c.data)).toEqual([{ categoryId: 'rec', subCategoryId: 'div' }]);
    expect(plan([row({ categorySource: 'rule' })], [interest]).changes).toEqual([]);
    expect(plan([row({ categoryLockedAt: new Date() })], [interest]).changes).toEqual([]);
    // Outras categorias do banco não são revistas aqui.
    expect(plan([row({ subCategoryId: null, type: 'expense' })], [bank({ categoryId: '02000000' })]).changes).toEqual([]);
  });

  it('linha do app que o banco não trouxe, dentro do período lido', () => {
    const gone = local({ id: 'l2', externalId: 'velho', description: 'Outra', fingerprint: 'f2' });
    const older = local({ id: 'l3', externalId: 'antigo', fingerprint: 'f3', transactionDate: new Date('2025-01-01T00:00:00.000Z') });
    const manual = local({ id: 'l4', source: 'manual', externalId: null, fingerprint: null });
    expect(plan([local(), gone, older, manual], [bank()])).toEqual({ ...EMPTY, unseen: [gone] });
    expect(plan([gone], [])).toEqual({ ...EMPTY, claimedIds: [] });
  });
});

describe('readHistory, applyReread e undoReread', () => {
  const goneRow = local({ id: 'l2', externalId: 'velho', fingerprint: 'f2' });
  const dollar = bank({ currencyCode: 'USD', amountInAccountCurrency: 109.54 });
  const extra = bank({ id: 'b2', description: 'Clínica', creditCardMetadata: { billId: 'pb' } });
  const pluggy = { listTransactions: jest.fn(), listTransactionsByIds: jest.fn() };
  const sync = { upsertTransactions: jest.fn(), removeTransactions: jest.fn() };

  beforeEach(() => {
    jest.resetAllMocks();
    (prisma.$transaction as jest.Mock).mockImplementation((run: (tx: unknown) => unknown) => run(prisma));
    db.transaction.createMany.mockResolvedValue({ count: 1 });
    db.account.findMany.mockResolvedValue([{ id: 'acc', name: 'Cartão', type: 'credit_card', externalId: 'p-acc' }]);
    db.category.findMany.mockResolvedValue([]);
    db.creditCardBill.findMany.mockResolvedValue([{ id: 'lb', externalId: 'pb' }]);
    db.transaction.findMany.mockResolvedValue([local(), goneRow, local({ id: 'l5', externalId: 'ainda', fingerprint: 'f5' })]);
    pluggy.listTransactions.mockResolvedValue([dollar, extra]);
    pluggy.listTransactionsByIds.mockResolvedValue([bank({ id: 'ainda' })]);
    sync.upsertTransactions.mockResolvedValue(['criada']);
    db.transaction.updateMany.mockResolvedValue({ count: 1 });
  });

  it('só lê o histórico das contas conectadas da pessoa e confirma pelo id o que sumiu', async () => {
    const [plan] = await readHistory(USER, pluggy);

    expect(db.account.findMany.mock.calls[0][0].where).toMatchObject({ userId: USER, connection: { status: 'active' } });
    expect(pluggy.listTransactions).toHaveBeenCalledWith('p-acc', {});
    expect(pluggy.listTransactionsByIds).toHaveBeenCalledWith('p-acc', ['velho', 'ainda']);
    expect(plan.gone.map((row) => row.id)).toEqual(['l2']);
    expect(plan.missing).toEqual([extra]);
    expect(db.transaction.updateMany).not.toHaveBeenCalled();
  });

  it('grava o arquivo de desfazer completo antes de mexer no banco', async () => {
    const saved: string[] = [];
    const save = jest.fn((content: string) => {
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
      saved.push(content);
    });

    await applyReread(USER, await readHistory(USER, pluggy), sync, save);

    expect(db.transaction.updateMany).toHaveBeenCalledWith({ where: { id: 'l1', userId: USER }, data: { amount: 109.54 } });
    expect(sync.upsertTransactions).toHaveBeenCalledWith({ id: 'acc', userId: USER }, [extra], { firstSync: false, billIds: new Map([['pb', 'lb']]), claimedIds: ['l1'] });
    expect(sync.removeTransactions).toHaveBeenCalledWith(USER, ['velho']);
    expect(saved).toHaveLength(1);
    expect(JSON.parse(saved[0])).toMatchObject({ userId: USER, missingIds: ['b2'], statementRows: [], changed: [{ id: 'l1', data: { amount: 20 } }], removed: [{ id: 'l2' }] });
  });

  const applied = async () => {
    const saved: string[] = [];
    await applyReread(USER, await readHistory(USER, pluggy), sync, (content) => saved.push(content));
    db.transaction.updateMany.mockClear();
    return saved[0];
  };

  it('desfaz tudo: valor antigo, linha criada (soltando a parceira) e linha removida', async () => {
    const saved = [await applied()];
    db.transaction.findMany.mockResolvedValue([{ id: 'criada' }]);

    await undoReread(USER, saved.at(-1) as string);

    expect(db.transaction.updateMany).toHaveBeenCalledWith({ where: { id: 'l1', userId: USER }, data: { amount: 20 } });
    expect(db.transaction.deleteMany).toHaveBeenCalledWith({ where: { userId: USER, id: { in: ['criada'] } } });
    expect(db.transaction.findMany).toHaveBeenLastCalledWith({ where: { userId: USER, externalId: { in: ['b2'] } }, select: { id: true } });
    expect(transferDetectionService.releasePartners).toHaveBeenCalledWith(USER, ['criada'], prisma);
    const [{ data, skipDuplicates }] = db.transaction.createMany.mock.calls[0];
    expect(skipDuplicates).toBe(true);
    expect(data).toEqual([expect.objectContaining({ id: 'l2', transactionDate: '2026-10-10T00:00:00.000Z' })]);
    expect(data[0]).not.toHaveProperty('offsetAmount');
  });

  it('gravação que parou no meio também se desfaz: nada criado, nada duplicado', async () => {
    sync.upsertTransactions.mockRejectedValue(new Error('timeout'));
    const saved: string[] = [];
    await expect(applyReread(USER, await readHistory(USER, pluggy), sync, (content) => saved.push(content))).rejects.toThrow('timeout');
    db.transaction.findMany.mockResolvedValue([]);
    db.transaction.createMany.mockResolvedValue({ count: 0 });

    await expect(undoReread(USER, saved[0])).resolves.toEqual({ created: 0, changed: 1, removed: 0 });
  });

  it('linha da conciliação adotada volta a ser a que era, sem ser apagada', async () => {
    db.transaction.findMany.mockResolvedValue([local(), local({ id: 'st', source: 'statement', externalId: null, fingerprint: null, importedFileId: 'arq' })]);
    const saved = await applied();
    db.transaction.findMany.mockResolvedValue([{ id: 'st' }]);

    await undoReread(USER, saved);

    expect(db.transaction.deleteMany).toHaveBeenCalledWith({ where: { userId: USER, id: { in: [] } } });
    expect(db.transaction.updateMany).toHaveBeenCalledWith({
      where: { id: 'st', userId: USER }, data: expect.objectContaining({ source: 'statement', externalId: null, importedFileId: 'arq' }),
    });
  });

  it.each([
    ['par detectado volta contando, para ser refeito', 'own_transfer', { excludedFromTotals: false, exclusionReason: null }],
    ['o que a pessoa excluiu continua fora', 'manual', { excludedFromTotals: true, exclusionReason: 'manual' }],
  ] as const)('linha removida que tinha par: %s', async (_name, exclusionReason, expected) => {
    db.transaction.findMany.mockResolvedValue([local(), { ...goneRow, pairedTransactionId: 'x', excludedFromTotals: true, exclusionReason }]);
    const saved = await applied();
    db.transaction.findMany.mockResolvedValue([]);

    await undoReread(USER, saved);

    expect(db.transaction.createMany.mock.calls[0][0].data).toEqual([expect.objectContaining({ id: 'l2', pairedTransactionId: null, ...expected })]);
  });

  it('recusa arquivo de outra pessoa ou inválido', async () => {
    await expect(undoReread('outro', JSON.stringify({ userId: USER, missingIds: [], statementRows: [], changed: [], removed: [] }))).rejects.toThrow('outro usuário');
    await expect(undoReread(USER, '{}')).rejects.toThrow();
    expect(db.transaction.deleteMany).not.toHaveBeenCalled();
  });
});
