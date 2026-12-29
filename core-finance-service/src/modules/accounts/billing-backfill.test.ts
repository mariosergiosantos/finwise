jest.mock('../../lib/prisma', () => ({
  prisma: { account: { findMany: jest.fn() }, transaction: { findMany: jest.fn(), updateMany: jest.fn() } },
}));

import { prisma } from '../../lib/prisma';
import {
  applyBillingBackfill,
  formatBillingBackfillReport,
  parseBillingBackfillArgs,
  parseBillingUndoFile,
  planBillingBackfill,
  undoBillingBackfill,
} from './billing-backfill';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const change = {
  id: 'tx-1',
  from: { billingDate: '2026-11-29', billingMonth: null },
  to: { billingDate: '2027-01-05', billingMonth: '2027-01-01' },
};
const row = {
  id: 'tx-1', source: 'manual', externalId: null, installmentNumber: null, bill: null, recurring: null,
  transactionDate: new Date('2026-11-29'), billingDate: new Date('2026-11-29'), billingMonth: null,
};

beforeEach(() => {
  jest.resetAllMocks();
  db.transaction.findMany.mockResolvedValue([row]);
  db.transaction.updateMany.mockResolvedValue({ count: 1 });
});

describe('planBillingBackfill', () => {
  it('planeja só os cartões com ciclo, do usuário pedido, sem gravar', async () => {
    db.account.findMany.mockResolvedValue([
      { id: 'card-1', userId: 'user-1', closingDay: 25, dueDay: 5, closeDate: null, dueDate: null },
      { id: 'card-2', userId: 'user-1', closingDay: null, dueDay: null, closeDate: null, dueDate: null },
    ]);

    expect(await planBillingBackfill('user-1')).toEqual([change]);
    expect(db.account.findMany.mock.calls[0][0].where).toEqual({ type: 'credit_card', userId: 'user-1' });
    expect(db.transaction.findMany).toHaveBeenCalledTimes(1);
    expect(db.transaction.updateMany).not.toHaveBeenCalled();
  });

  it('linha com o mês ajustado à mão fica fora do plano', async () => {
    db.account.findMany.mockResolvedValue([{ id: 'card-1', userId: 'user-1', closingDay: 25, dueDay: 5, closeDate: null, dueDate: null }]);
    db.transaction.findMany.mockResolvedValue([{ ...row, billingMonthLockedAt: new Date('2026-12-01') }]);

    expect(await planBillingBackfill('user-1')).toEqual([]);
  });
});

describe('applyBillingBackfill e undoBillingBackfill', () => {
  it('só grava a linha que continua como o plano a viu, e o desfazer faz o caminho de volta', async () => {
    await applyBillingBackfill([change]);
    await undoBillingBackfill([change]);

    const before = { billingDate: new Date('2026-11-29'), billingMonth: null };
    const after = { billingDate: new Date('2027-01-05'), billingMonth: new Date('2027-01-01') };
    expect(db.transaction.updateMany.mock.calls.map(([args]) => args)).toEqual([
      // O ajuste manual feito depois do plano (ou do apply) fica como está.
      { where: { id: 'tx-1', billingMonthLockedAt: null, ...before }, data: after },
      { where: { id: 'tx-1', billingMonthLockedAt: null, ...after }, data: before },
    ]);
  });

  it('linha mexida depois não entra na lista do que foi gravado', async () => {
    db.transaction.updateMany.mockResolvedValue({ count: 0 });

    expect(await applyBillingBackfill([change])).toEqual([]);
  });
});

describe('argumentos, arquivo de desfazer e relatório', () => {
  it('lê os argumentos e recusa os desconhecidos ou sem valor', () => {
    expect(parseBillingBackfillArgs([])).toEqual({ userId: undefined, apply: false, undoFile: undefined });
    expect(parseBillingBackfillArgs(['--user', 'u1', '--apply'])).toMatchObject({ userId: 'u1', apply: true });
    expect(parseBillingBackfillArgs(['--undo', 'a.json']).undoFile).toBe('a.json');
    expect(() => parseBillingBackfillArgs(['--user', '--apply'])).toThrow('precisa de um valor');
    expect(() => parseBillingBackfillArgs(['--tudo'])).toThrow('desconhecido');
  });

  it('recusa arquivo de desfazer que não é o dele', () => {
    expect(parseBillingUndoFile(JSON.stringify({ version: 1, changes: [change] })).changes).toEqual([change]);
    expect(() => parseBillingUndoFile('x')).toThrow('nao e JSON');
    expect(() => parseBillingUndoFile('{"version":2,"changes":[]}')).toThrow('versao');
  });

  it('o relatório diz se gravou e não traz descrição nem valor', () => {
    expect(formatBillingBackfillReport([], { apply: false })).toContain('Nada a ajustar');
    expect(formatBillingBackfillReport([change], { apply: false })).toContain('nada foi gravado');
    expect(formatBillingBackfillReport(Array(12).fill(change), { apply: true })).toContain('e mais 2');
  });
});
