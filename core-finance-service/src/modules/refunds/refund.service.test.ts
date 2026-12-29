jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: { findMany: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn() },
    transactionRefund: { findMany: jest.fn(), createMany: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { RefundService } from './refund.service';

const db = prisma as unknown as {
  transaction: Record<'findMany' | 'findFirst' | 'updateMany', jest.Mock>;
  transactionRefund: Record<'findMany' | 'createMany' | 'deleteMany', jest.Mock>;
  $transaction: jest.Mock;
};
const NOW = new Date('2026-11-30T12:00:00Z');
const service = new RefundService({ now: () => NOW });
const card = { id: 'card', name: 'Cartão', type: 'credit_card' };

const row = (id: string, type: string, amount: string, date: string, over: Record<string, unknown> = {}) => ({
  id, type, amount, offsetAmount: '0', transactionDate: new Date(`${date}T15:00:00Z`), description: 'LOJA AZUL', account: card, ...over,
});
const purchase = row('p1', 'expense', '100.00', '2026-11-10');
const refund = row('r1', 'income', '100.00', '2026-11-20', { description: 'ESTORNO LOJA AZUL' });

beforeEach(() => {
  jest.resetAllMocks();
  db.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(prisma));
});

const CHECKED = [
  { id: 'p1', type: 'expense', amount: '100', offsetAmount: '100', excludedFromTotals: false },
  { id: 'r1', type: 'income', amount: '100', offsetAmount: '100', excludedFromTotals: false },
];
/** 1ª leitura: candidatas. 2ª em diante: conferência depois do vínculo. */
const arrange = (rows: unknown[], after: unknown[] = CHECKED) =>
  db.transaction.findMany.mockResolvedValueOnce(rows).mockResolvedValue(after);

describe('detectForUser', () => {
  it('simulação devolve o par e não grava', async () => {
    arrange([purchase, refund]);
    const report = await service.detectForUser('u1');
    expect(report).toEqual({
      applied: false,
      pairs: [{
        refund: { id: 'r1', date: '2026-11-20', amount: 100, description: 'ESTORNO LOJA AZUL', accountName: 'Cartão' },
        original: { id: 'p1', date: '2026-11-10', amount: 100, description: 'LOJA AZUL', accountName: 'Cartão' },
      }],
    });
    expect(db.$transaction).not.toHaveBeenCalled();
    // Já vinculada ou desfeita pela pessoa: nem é lida. O Pix para conta própria só concorre.
    expect(db.transaction.findMany.mock.calls[0][0].where).toEqual({
      userId: 'u1', OR: [{ excludedFromTotals: false, investmentMovementId: null }, { exclusionReason: 'own_transfer' }], accountId: { not: null }, offsetAmount: 0, refundLockedAt: null,
    });
  });

  it('com apply grava o vínculo', async () => {
    arrange([purchase, refund]);
    expect((await service.detectForUser('u1', { apply: true })).pairs).toHaveLength(1);
    expect(db.transactionRefund.createMany).toHaveBeenCalledWith({
      data: [{ userId: 'u1', refundId: 'r1', originalId: 'p1', amount: 100 }],
    });
  });

  it('a janela vale para o estorno e lê compras bem mais antigas', async () => {
    arrange([purchase, refund]);
    expect((await service.detectForUser('u1', { sinceDays: 5 })).pairs).toEqual([]);
    expect(db.transaction.findMany.mock.calls[0][0].where.transactionDate.gte.toISOString().slice(0, 10)).toBe('2026-07-28');
  });

  it('restringe aos ids da importação', async () => {
    arrange([purchase, refund]);
    expect((await service.detectForUser('u1', { transactionIds: ['outra'] })).pairs).toEqual([]);
    arrange([purchase, refund]);
    expect((await service.detectForUser('u1', { transactionIds: ['p1'] })).pairs).toHaveLength(1);
  });

  it.each(['P2002', 'P2003', 'P2034'])('par repetido, linha excluída no caminho ou deadlock (%s) não derruba a rodada', async (code) => {
    arrange([purchase, refund]);
    db.transactionRefund.createMany.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('x', { code, clientVersion: 'x' }));
    expect((await service.detectForUser('u1', { apply: true })).pairs).toEqual([]);
  });

  it('valor já abatido ou tipo trocado no caminho: não grava; erro inesperado sobe', async () => {
    arrange([purchase, refund], [
      { id: 'p1', type: 'income', amount: '100', offsetAmount: '0', excludedFromTotals: false },
      { id: 'r1', type: 'income', amount: '100', offsetAmount: '0', excludedFromTotals: false },
    ]);
    expect((await service.detectForUser('u1', { apply: true })).pairs).toEqual([]);

    arrange([purchase, refund], [{ amount: '100', offsetAmount: '200', excludedFromTotals: false }]);
    expect((await service.detectForUser('u1', { apply: true })).pairs).toEqual([]);

    arrange([purchase, refund]);
    db.transactionRefund.createMany.mockRejectedValueOnce(new Error('banco fora'));
    await expect(service.detectForUser('u1', { apply: true })).rejects.toThrow('banco fora');
  });

  it('linha sem conta não entra', async () => {
    arrange([purchase, { ...refund, account: null }]);
    expect((await service.detectForUser('u1')).pairs).toEqual([]);
  });
});

describe('listCandidates', () => {
  it('sentido oposto, até o dia do estorno, mesmo valor primeiro, sem repetir nem trazer já abatidos', async () => {
    db.transaction.findFirst.mockResolvedValue({ ...refund, offsetAmount: '20' });
    db.transaction.findMany
      .mockResolvedValueOnce([purchase])
      .mockResolvedValueOnce([row('p2', 'expense', '80', '2026-11-19', { offsetAmount: '30' }), purchase, row('p3', 'expense', '5', '2026-11-01', { offsetAmount: '5' })]);

    const result = await service.listCandidates('u1', 'r1', '50%');

    expect(result).toMatchObject({ remaining: 80, candidates: [{ id: 'p1', remaining: 100 }, { id: 'p2', remaining: 50 }] });
    expect(db.transaction.findMany.mock.calls[1][0].where).toMatchObject({
      userId: 'u1', type: 'expense', excludedFromTotals: false, investmentMovementId: null, id: { not: 'r1' },
      transactionDate: { lt: new Date('2026-11-21T00:00:00Z') },
      description: { contains: '50\\%', mode: 'insensitive' },
    });
  });

  it('despesa (Pix devolvido) procura receitas; lançamento de outra pessoa não existe', async () => {
    db.transaction.findFirst.mockResolvedValueOnce(row('x', 'expense', '10', '2026-11-20')).mockResolvedValueOnce(null);
    db.transaction.findMany.mockResolvedValue([]);
    await service.listCandidates('u1', 'x');
    expect(db.transaction.findMany.mock.calls[0][0].where.type).toBe('income');
    expect(await service.listCandidates('u1', 'alheio')).toEqual({ notFound: true });
  });
});

describe('link', () => {

  it('um estorno cobre várias parcelas, da mais antiga para a mais nova, e a última fica parcial', async () => {
    arrange([refund, row('b', 'expense', '60', '2026-10-10'), row('a', 'expense', '60', '2026-09-10')]);
    expect(await service.link('u1', 'r1', ['b', 'a'])).toEqual({ ok: true });
    expect(db.transactionRefund.createMany.mock.calls[0][0].data).toEqual([
      { userId: 'u1', refundId: 'r1', originalId: 'a', amount: 60 },
      { userId: 'u1', refundId: 'r1', originalId: 'b', amount: 40 },
    ]);
  });

  it('devolução parcial usa só o que ainda resta dos dois lados', async () => {
    arrange([{ ...refund, offsetAmount: '70' }, { ...purchase, offsetAmount: '80' }]);
    await service.link('u1', 'r1', ['p1']);
    expect(db.transactionRefund.createMany.mock.calls[0][0].data[0].amount).toBe(20);
  });

  it.each([
    ['mesmo sentido', [refund, row('p1', 'income', '10', '2026-11-01')]],
    ['original posterior', [refund, row('p1', 'expense', '10', '2026-11-21')]],
    ['nada mais a abater', [refund, { ...purchase, offsetAmount: '100' }]],
  ])('recusa: %s', async (_name, rows) => {
    arrange(rows);
    expect(await service.link('u1', 'r1', ['p1'])).toEqual({ conflict: true });
    expect(db.transactionRefund.createMany).not.toHaveBeenCalled();
  });

  it.each([
    ['estorno inexistente', [purchase], ['p1']],
    ['original de outra pessoa', [refund], ['alheio']],
    ['um dos originais não existe', [refund, purchase], ['p1', 'alheio']],
    ['ele mesmo', [refund], ['r1']],
  ])('404: %s', async (_name, rows, ids) => {
    arrange(rows);
    expect(await service.link('u1', 'r1', ids)).toEqual({ notFound: true });
  });

  it('corrida: se a linha saiu dos totais no meio, nada fica vinculado', async () => {
    arrange([refund, purchase], [{ amount: '100', offsetAmount: '100', excludedFromTotals: true }]);
    expect(await service.link('u1', 'r1', ['p1'])).toEqual({ conflict: true });
  });
});

describe('unlink e undo', () => {
  it('desfaz por qualquer lado e trava só o estorno', async () => {
    db.transactionRefund.findMany.mockResolvedValue([{ refundId: 'r1' }]);
    expect(await service.unlink('u1', 'p1')).toEqual({ ok: true });
    expect(db.transactionRefund.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1', OR: [{ refundId: 'p1' }, { originalId: 'p1' }] } });
    expect(db.transaction.updateMany).toHaveBeenCalledWith({ where: { userId: 'u1', id: { in: ['r1'] } }, data: { refundLockedAt: NOW } });
  });

  it('sem vínculo é 404', async () => {
    db.transactionRefund.findMany.mockResolvedValue([]);
    expect(await service.unlink('u1', 'p1')).toEqual({ notFound: true });
    expect(db.transactionRefund.deleteMany).not.toHaveBeenCalled();
  });

  it('undo do backfill apaga só os pares informados e não trava', async () => {
    db.transactionRefund.deleteMany.mockResolvedValue({ count: 1 });
    expect(await service.undo('u1', [{ refundId: 'r1', originalId: 'p1' }])).toBe(1);
    expect(await service.undo('u1', [])).toBe(0);
    expect(db.transactionRefund.deleteMany).toHaveBeenCalledTimes(1);
    expect(db.transaction.updateMany).not.toHaveBeenCalled();
  });
});
