jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findMany: jest.fn() },
    transaction: { findMany: jest.fn(), findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    transferSuggestion: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

import { prisma } from '../../lib/prisma';
import { TransferDetectionService } from './transfer-detection.service';

const db = prisma as unknown as {
  account: { findMany: jest.Mock };
  transaction: { findMany: jest.Mock; findFirst: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  transferSuggestion: Record<'findMany' | 'findFirst' | 'create' | 'upsert' | 'update' | 'updateMany', jest.Mock>;
  $transaction: jest.Mock;
};

const USER = 'user-1';
const NOW = new Date('2026-11-19T12:00:00Z');

const accounts = [
  { id: 'a-bank', name: 'Itau', type: 'checking', holderName: 'Maria Silva' },
  { id: 'a-card', name: 'Cartao', type: 'credit_card', holderName: null },
];

function tx(id: string, accountId: string, type: 'expense' | 'income', amount: number, date: string, description: string) {
  return { id, accountId, type, amount, transactionDate: new Date(`${date}T00:00:00Z`), description };
}

const billExpense = tx('e1', 'a-bank', 'expense', 150.5, '2026-11-10', 'PAGTO ELETRON COBRANCA');
const billIncome = tx('i1', 'a-card', 'income', 150.5, '2026-11-10', 'Pagamento recebido');

describe('TransferDetectionService', () => {
  let service: TransferDetectionService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new TransferDetectionService({ now: () => NOW });
    db.account.findMany.mockResolvedValue(accounts);
    db.transaction.findMany.mockResolvedValue([billExpense, billIncome]);
    db.transferSuggestion.findMany.mockResolvedValue([]);
    db.transferSuggestion.findFirst.mockResolvedValue(null);
    db.$transaction.mockImplementation(async (fn: (client: unknown) => unknown) => fn(prisma));
  });

  it('detectForUser sem apply não grava nada e devolve o relatório', async () => {
    const report = await service.detectForUser(USER);

    expect(report.applied).toBe(false);
    expect(report.autoPairs).toHaveLength(1);
    expect(report.autoPairs[0]).toMatchObject({
      reason: 'bill_payment',
      evidence: 'bill_payment',
      expense: { id: 'e1', amount: 150.5, accountName: 'Itau' },
      income: { id: 'i1', accountName: 'Cartao' },
    });
    expect(report.changedTransactionIds).toEqual([]);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.transaction.updateMany).not.toHaveBeenCalled();
    expect(db.transferSuggestion.upsert).not.toHaveBeenCalled();
    expect(db.transferSuggestion.create).not.toHaveBeenCalled();
    expect(JSON.stringify(report)).not.toContain('Maria Silva');
  });

  it('apply marca as duas pontas: excludedFromTotals true, exclusionReason, pairedTransactionId cruzado, sem transferGroupId', async () => {
    const report = await service.detectForUser(USER, { apply: true });

    expect(report.applied).toBe(true);
    expect(report.changedTransactionIds.sort()).toEqual(['e1', 'i1']);
    const calls = db.transaction.updateMany.mock.calls.map((c) => c[0]);
    expect(calls).toContainEqual(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'e1', userId: USER }),
        data: { excludedFromTotals: true, exclusionReason: 'bill_payment', pairedTransactionId: 'i1' },
      }),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'i1', userId: USER }),
        data: { excludedFromTotals: true, exclusionReason: 'bill_payment', pairedTransactionId: 'e1' },
      }),
    );
    for (const call of calls) expect(call.data).not.toHaveProperty('transferGroupId');
  });

  it('não considera candidatas já excluídas, com transferGroupId ou de conta de outro usuário', async () => {
    await service.detectForUser(USER);

    expect(db.account.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: USER } }));
    const where = db.transaction.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      userId: USER,
      accountId: { in: ['a-bank', 'a-card'] },
      transferGroupId: null,
      excludedFromTotals: false,
    });
  });

  it('só lê transações dos últimos sinceDays dias quando informado', async () => {
    await service.detectForUser(USER, { sinceDays: 30 });
    expect(db.transaction.findMany.mock.calls[0][0].where.transactionDate).toEqual({
      gte: new Date('2026-10-20T00:00:00Z'),
    });

    db.transaction.findMany.mockClear();
    await service.detectForUser(USER);
    expect(db.transaction.findMany.mock.calls[0][0].where).not.toHaveProperty('transactionDate');
  });

  describe('sugestões', () => {
    // Duas entradas de mesmo valor: ambiguo, vira sugestao (nunca automatico).
    const ambiguous = [
      tx('e1', 'a-bank', 'expense', 100, '2026-11-10', 'Pix enviado - DES Maria Silva'),
      tx('i1', 'a-card', 'income', 100, '2026-11-10', 'Credito'),
      tx('i2', 'a-card', 'income', 100, '2026-11-11', 'Credito'),
    ];

    it('idempotente: rodar duas vezes não duplica sugestões e não toca em dismissed', async () => {
      db.transaction.findMany.mockResolvedValue(ambiguous);
      await service.detectForUser(USER, { apply: true });
      await service.detectForUser(USER, { apply: true });

      const upserts = db.transferSuggestion.upsert.mock.calls.map((c) => c[0]);
      expect(upserts).toHaveLength(4);
      for (const upsert of upserts) {
        expect(upsert.update).toEqual({});
        expect(upsert.where).toHaveProperty('expenseId_incomeId');
      }
      expect(db.transferSuggestion.update).not.toHaveBeenCalled();
      expect(db.transferSuggestion.updateMany).not.toHaveBeenCalled();
    });

    it('selfPix que já tem sugestão de par não ganha segunda sugestão self_pix', async () => {
      db.transaction.findMany.mockResolvedValue(ambiguous);
      const report = await service.detectForUser(USER, { apply: true });

      expect(report.suggestedPairs).toHaveLength(2);
      expect(db.transferSuggestion.create).not.toHaveBeenCalled();
      expect(report.selfPix).toEqual([]);
    });

    it('selfPix sem par cria uma sugestão self_pix uma única vez', async () => {
      db.transaction.findMany.mockResolvedValue([ambiguous[0]]);
      await service.detectForUser(USER, { apply: true });
      expect(db.transferSuggestion.create).toHaveBeenCalledWith({
        data: { userId: USER, kind: 'self_pix', expenseId: 'e1', incomeId: null, reason: 'own_transfer' },
      });

      db.transferSuggestion.create.mockClear();
      db.transferSuggestion.findFirst.mockResolvedValue({ id: 's1' });
      await service.detectForUser(USER, { apply: true });
      expect(db.transferSuggestion.create).not.toHaveBeenCalled();
    });

    it('par ou selfPix com sugestão dismissed é ignorado', async () => {
      db.transaction.findMany.mockResolvedValue([...ambiguous, billExpense, billIncome]);
      db.transferSuggestion.findMany.mockResolvedValue([
        { expenseId: 'e1', incomeId: 'i1' },
        { expenseId: 'e1', incomeId: 'i2' },
        { expenseId: 'e1', incomeId: null },
      ]);
      const report = await service.detectForUser(USER, { apply: true });

      expect(report.suggestedPairs).toEqual([]);
      expect(report.selfPix).toEqual([]);
      expect(db.transferSuggestion.upsert).not.toHaveBeenCalled();
      expect(db.transferSuggestion.create).not.toHaveBeenCalled();
      expect(db.transferSuggestion.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: USER, status: 'dismissed' } }),
      );
    });

    it('auto-par com sugestão dismissed não é aplicado', async () => {
      db.transferSuggestion.findMany.mockResolvedValue([{ expenseId: 'e1', incomeId: 'i1' }]);
      const report = await service.detectForUser(USER, { apply: true });

      expect(report.autoPairs).toEqual([]);
      expect(report.changedTransactionIds).toEqual([]);
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
    });
  });

  it('holderNames vem de Account.holderName das contas do usuário (nulos ignorados)', async () => {
    // Pix para o titular so e reconhecido se holderName chegou nas regras.
    db.transaction.findMany.mockResolvedValue([
      tx('e1', 'a-bank', 'expense', 100, '2026-11-10', 'Pix enviado - DES Maria Silva'),
    ]);
    const report = await service.detectForUser(USER);
    expect(report.selfPix.map((i) => i.id)).toEqual(['e1']);

    db.account.findMany.mockResolvedValue(accounts.map((a) => ({ ...a, holderName: null })));
    const without = await service.detectForUser(USER);
    expect(without.selfPix).toEqual([]);
  });

  describe('resolveSuggestion', () => {
    const pair = { id: 's1', userId: USER, kind: 'pair', expenseId: 'e1', incomeId: 'i1', reason: 'own_transfer' };

    it('accept marca a transação e recusa as outras sugestões da mesma saída/entrada', async () => {
      db.transferSuggestion.findFirst.mockResolvedValue(pair);
      const result = await service.resolveSuggestion(USER, 's1', 'accept');

      expect(result).toEqual({ ok: true });
      expect(db.transferSuggestion.findFirst).toHaveBeenCalledWith({ where: { id: 's1', userId: USER } });
      const calls = db.transaction.updateMany.mock.calls.map((c) => c[0]);
      expect(calls).toContainEqual(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'e1', userId: USER }),
          data: { excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'i1' },
        }),
      );
      expect(calls).toContainEqual(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'i1', userId: USER }),
          data: { excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'e1' },
        }),
      );
      expect(db.transferSuggestion.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { status: 'accepted', resolvedAt: NOW },
      });
      expect(db.transferSuggestion.updateMany).toHaveBeenCalledWith({
        where: {
          userId: USER,
          status: 'pending',
          id: { not: 's1' },
          OR: [{ expenseId: 'e1' }, { incomeId: 'i1' }],
        },
        data: { status: 'dismissed', resolvedAt: NOW },
      });
    });

    it('accept de self_pix marca só a saída, sem parceira', async () => {
      db.transferSuggestion.findFirst.mockResolvedValue({ ...pair, kind: 'self_pix', incomeId: null });
      await service.resolveSuggestion(USER, 's1', 'accept');

      const calls = db.transaction.updateMany.mock.calls.map((c) => c[0]);
      expect(calls).toHaveLength(1);
      expect(calls[0].data).toEqual({ excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: null });
      expect(db.transferSuggestion.updateMany.mock.calls[0][0].where.OR).toEqual([{ expenseId: 'e1' }]);
    });

    it('dismiss só grava dismissed', async () => {
      db.transferSuggestion.findFirst.mockResolvedValue(pair);
      const result = await service.resolveSuggestion(USER, 's1', 'dismiss');

      expect(result).toEqual({ ok: true });
      expect(db.transferSuggestion.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { status: 'dismissed', resolvedAt: NOW },
      });
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
      expect(db.transferSuggestion.updateMany).not.toHaveBeenCalled();
    });

    it('sugestão de outro usuário → notFound', async () => {
      db.transferSuggestion.findFirst.mockResolvedValue(null);
      expect(await service.resolveSuggestion('intruso', 's1', 'accept')).toEqual({ notFound: true });
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
      expect(db.transferSuggestion.update).not.toHaveBeenCalled();
    });
  });

  describe('unflagPair', () => {
    it('desmarca a transação e a parceira, limpa pairedTransactionId e grava dismissed para as duas', async () => {
      db.transaction.findFirst
        .mockResolvedValueOnce({ id: 'e1', type: 'expense', pairedTransactionId: 'i1', exclusionReason: 'bill_payment' })
        .mockResolvedValueOnce({ id: 'i1', type: 'income', pairedTransactionId: 'e1', exclusionReason: 'bill_payment' });

      await service.unflagPair(USER, 'e1');

      const calls = db.transaction.updateMany.mock.calls.map((c) => c[0]);
      for (const id of ['e1', 'i1']) {
        expect(calls).toContainEqual(
          expect.objectContaining({
            where: expect.objectContaining({ id, userId: USER }),
            data: { excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null },
          }),
        );
      }
      expect(db.transferSuggestion.upsert).toHaveBeenCalledWith({
        where: { expenseId_incomeId: { expenseId: 'e1', incomeId: 'i1' } },
        create: expect.objectContaining({
          userId: USER,
          kind: 'pair',
          status: 'dismissed',
          expenseId: 'e1',
          incomeId: 'i1',
          reason: 'bill_payment',
        }),
        update: { status: 'dismissed', resolvedAt: NOW },
      });
    });

    it('chamado pela ponta de entrada resolve a saída corretamente', async () => {
      db.transaction.findFirst
        .mockResolvedValueOnce({ id: 'i1', type: 'income', pairedTransactionId: 'e1', exclusionReason: 'own_transfer' })
        .mockResolvedValueOnce({ id: 'e1', type: 'expense', pairedTransactionId: 'i1', exclusionReason: 'own_transfer' });
      await service.unflagPair(USER, 'i1');
      expect(db.transferSuggestion.upsert.mock.calls[0][0].where.expenseId_incomeId).toEqual({
        expenseId: 'e1',
        incomeId: 'i1',
      });
    });

    it('sem parceira (self_pix aceito) desmarca e grava dismissed de self_pix', async () => {
      db.transaction.findFirst.mockResolvedValueOnce({
        id: 'e1',
        type: 'expense',
        pairedTransactionId: null,
        exclusionReason: 'own_transfer',
      });
      db.transferSuggestion.findFirst.mockResolvedValue({ id: 's9' });

      await service.unflagPair(USER, 'e1');

      expect(db.transaction.updateMany).toHaveBeenCalledTimes(1);
      expect(db.transferSuggestion.update).toHaveBeenCalledWith({
        where: { id: 's9' },
        data: { status: 'dismissed', resolvedAt: NOW },
      });
    });

    it('transação de outro usuário ou inexistente não grava nada', async () => {
      db.transaction.findFirst.mockResolvedValue(null);
      await service.unflagPair('intruso', 'e1');
      expect(db.transaction.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: 'e1', userId: 'intruso' }) }),
      );
      expect(db.$transaction).not.toHaveBeenCalled();
    });
  });

  it('undo reverte excludedFromTotals, exclusionReason e pairedTransactionId dos ids informados', async () => {
    await service.undo(USER, ['e1', 'i1']);

    expect(db.transaction.updateMany).toHaveBeenCalledWith({
      where: { userId: USER, id: { in: ['e1', 'i1'] }, transferGroupId: null },
      data: { excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null },
    });
  });

  it('undo com lista vazia não consulta o banco', async () => {
    await service.undo(USER, []);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.transaction.updateMany).not.toHaveBeenCalled();
  });
});
