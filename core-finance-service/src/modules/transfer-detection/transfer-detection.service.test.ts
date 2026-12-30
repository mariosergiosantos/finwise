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

import * as rules from './transfer-detection.rules';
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
  return { id, accountId, type, status: 'confirmed', amount, transactionDate: new Date(`${date}T00:00:00Z`), description };
}

const billExpense = tx('e1', 'a-bank', 'expense', 150.5, '2026-11-10', 'Pagamento de fatura cartao');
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
    db.transaction.updateMany.mockResolvedValue({ count: 1 });
    db.transferSuggestion.updateMany.mockResolvedValue({ count: 1 });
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
    for (const call of calls) {
      expect(call.where).toMatchObject({
        excludedFromTotals: false,
        pairedTransactionId: null,
        transferGroupId: null,
        detectionLockedAt: null,
      });
    }
  });

  it('apply resolve como accepted as sugestões pendentes das pontas que marcou', async () => {
    await service.detectForUser(USER, { apply: true });

    expect(db.transferSuggestion.updateMany).toHaveBeenCalledWith({
      where: {
        userId: USER,
        status: 'pending',
        OR: [{ expenseId: { in: ['e1', 'i1'] } }, { incomeId: { in: ['e1', 'i1'] } }],
      },
      data: { status: 'accepted', resolvedAt: NOW },
    });
  });

  it('apply que não consegue marcar uma ponta (count 0) falha para reverter a transação', async () => {
    db.transaction.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await expect(service.detectForUser(USER, { apply: true })).rejects.toThrow();
    expect(db.transferSuggestion.updateMany).not.toHaveBeenCalled();
  });

  it('carrega pendente só se for crédito de cartão: saída e crédito em conta corrente pendentes são descartados', async () => {
    db.account.findMany.mockResolvedValue([
      ...accounts,
      { id: 'a-bank2', name: 'Bradesco', type: 'checking', holderName: null },
    ]);
    db.transaction.findMany.mockResolvedValue([
      // crédito pendente em conta corrente, oposto a uma saída confirmada com indício de transferência
      tx('e7', 'a-bank', 'expense', 50, '2026-11-10', 'Transferência enviada'),
      { ...tx('i8', 'a-bank2', 'income', 50, '2026-11-10', 'Transferência recebida'), status: 'pending' },
      // saída pendente com texto de fatura, oposta a um crédito confirmado no cartão
      { ...tx('e8', 'a-bank', 'expense', 80, '2026-11-10', 'Pagamento de fatura cartao'), status: 'pending' },
      tx('i7', 'a-card', 'income', 80, '2026-11-10', 'Pagamento recebido'),
    ]);
    const spy = jest.spyOn(rules, 'detectTransfers');
    const report = await service.detectForUser(USER);
    // O serviço já descarta as pendentes indevidas antes das regras (defesa em profundidade).
    const passed = (spy.mock.calls[0][0] as Array<{ id: string }>).map((c) => c.id);
    expect(passed).toEqual(['e7', 'i7']);
    spy.mockRestore();
    const ids = [...report.autoPairs, ...report.suggestedPairs].flatMap((p) => [p.expense.id, p.income.id]);
    expect(report.autoPairs).toEqual([]);
    expect(ids).not.toContain('i8');
    expect(ids).not.toContain('e8');
  });

  it('carrega o crédito pendente do cartão como candidato (select traz status)', async () => {
    db.account.findMany.mockResolvedValue([accounts[0], { ...accounts[1], name: 'Cartao XP' }]);
    const pendingCardIncome = { ...billIncome, id: 'i9', description: 'Pagamento Efetuado', status: 'pending' };
    db.transaction.findMany.mockResolvedValue([
      { ...billExpense, description: 'PAGTO ELETRON  COBRANCA - BANCO XP S.A' },
      pendingCardIncome,
    ]);
    const report = await service.detectForUser(USER);
    expect(db.transaction.findMany.mock.calls[0][0].select).toMatchObject({ status: true });
    expect(report.autoPairs.map((p) => p.income.id)).toEqual(['i9']);
  });

  it('não considera candidatas já pareadas, com transferGroupId ou de conta de outro usuário', async () => {
    await service.detectForUser(USER);

    expect(db.account.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: USER } }));
    const where = db.transaction.findMany.mock.calls[0][0].where;
    expect(where).toEqual({
      userId: USER,
      accountId: { in: ['a-bank', 'a-card'] },
      status: { in: ['confirmed', 'pending'] },
      OR: [
        { transferGroupId: null, excludedFromTotals: false, pairedTransactionId: null, offsetAmount: 0, detectionLockedAt: null },
        // Já fora dos totais e sem par: só referência para o outro lado.
        {
          excludedFromTotals: true, pairedTransactionId: null, transferGroupId: null, goalContributionId: null, investmentMovementId: null,
          offsetAmount: 0, OR: [{ exclusionReason: null }, { exclusionReason: { in: ['own_transfer', 'bill_payment', 'manual'] } }],
        },
      ],
    });
  });

  it('só lê transações dos últimos sinceDays dias (alargados em 2x a distância máxima) quando informado', async () => {
    await service.detectForUser(USER, { sinceDays: 30 });
    // since = 2026-10-20; lido desde 4 dias antes para o grau das pernas de borda ser exato.
    expect(db.transaction.findMany.mock.calls[0][0].where.transactionDate).toEqual({
      gte: new Date('2026-10-16T00:00:00Z'),
    });

    db.transaction.findMany.mockClear();
    await service.detectForUser(USER);
    expect(db.transaction.findMany.mock.calls[0][0].where).not.toHaveProperty('transactionDate');
  });

  describe('só os pares com uma ponta no lote importado (transactionIds)', () => {
    // Par antigo elegivel, sem relacao com o lote (ex.: desfeito pelo --undo do backfill).
    const oldExpense = tx('e-old', 'a-bank', 'expense', 90, '2026-03-10', 'Pagamento de fatura cartao');
    const oldIncome = tx('i-old', 'a-card', 'income', 90, '2026-03-10', 'Pagamento recebido');

    beforeEach(() => db.transaction.findMany.mockResolvedValue([billExpense, billIncome, oldExpense, oldIncome]));

    it('par antigo elegível sem relação com o lote não é marcado nem sugerido', async () => {
      const report = await service.detectForUser(USER, { apply: true, sinceDays: 400, transactionIds: ['i1'] });

      expect(report.autoPairs.map((p) => p.expense.id)).toEqual(['e1']);
      expect(report.changedTransactionIds.sort()).toEqual(['e1', 'i1']);
      const touched = db.transaction.updateMany.mock.calls.map((c) => c[0].where.id);
      expect(touched).not.toContain('e-old');
      expect(touched).not.toContain('i-old');
    });

    it('a ponta do lote pareia com uma parceira que já estava no banco', async () => {
      const report = await service.detectForUser(USER, { transactionIds: ['e1'] });

      expect(report.autoPairs.map((p) => [p.expense.id, p.income.id])).toEqual([['e1', 'i1']]);
    });

    it('sugestões e self_pix também ficam restritos ao lote', async () => {
      db.transaction.findMany.mockResolvedValue([
        tx('e1', 'a-bank', 'expense', 100, '2026-11-10', 'Pix enviado - DES Maria Silva'),
        tx('i1', 'a-card', 'income', 100, '2026-11-10', 'Credito'),
        tx('i2', 'a-card', 'income', 100, '2026-11-11', 'Credito'),
        tx('e9', 'a-bank', 'expense', 40, '2026-11-12', 'Pix enviado - DES Maria Silva'),
      ]);

      const report = await service.detectForUser(USER, { transactionIds: ['i2'] });

      expect(report.suggestedPairs.map((p) => [p.expense.id, p.income.id])).toEqual([['e1', 'i2']]);
      expect(report.selfPix).toEqual([]);
    });

    it('lista vazia não marca nada', async () => {
      const report = await service.detectForUser(USER, { apply: true, transactionIds: [] });

      expect(report.autoPairs).toEqual([]);
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
    });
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
        { expenseId: 'e1', incomeId: 'i1', status: 'dismissed' },
        { expenseId: 'e1', incomeId: 'i2', status: 'dismissed' },
        { expenseId: 'e1', incomeId: null, status: 'dismissed' },
      ]);
      const report = await service.detectForUser(USER, { apply: true });

      expect(report.suggestedPairs).toEqual([]);
      expect(report.selfPix).toEqual([]);
      expect(db.transferSuggestion.upsert).not.toHaveBeenCalled();
      expect(db.transferSuggestion.create).not.toHaveBeenCalled();
      expect(db.transferSuggestion.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: USER, status: { in: ['dismissed', 'pending'] } } }),
      );
    });

    it('auto-par com sugestão dismissed não é aplicado', async () => {
      db.transferSuggestion.findMany.mockResolvedValue([{ expenseId: 'e1', incomeId: 'i1', status: 'dismissed' }]);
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
      expect(db.transferSuggestion.findFirst).toHaveBeenCalledWith({ where: { id: 's1', userId: USER, status: 'pending' } });
      const calls = db.transaction.updateMany.mock.calls.map((c) => c[0]);
      expect(calls).toContainEqual(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'e1', userId: USER }),
          data: { excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'i1', detectionLockedAt: null },
        }),
      );
      expect(calls).toContainEqual(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'i1', userId: USER }),
          data: { excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'e1', detectionLockedAt: null },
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
      expect(calls[0].data).toEqual({
        excludedFromTotals: true,
        exclusionReason: 'own_transfer',
        pairedTransactionId: null,
        detectionLockedAt: null,
      });
      expect(calls[0].where).not.toHaveProperty('detectionLockedAt');
      expect(db.transferSuggestion.updateMany.mock.calls[0][0].where.OR).toEqual([{ expenseId: 'e1' }]);
    });

    it('dismiss só grava dismissed', async () => {
      db.transferSuggestion.findFirst.mockResolvedValue(pair);
      const result = await service.resolveSuggestion(USER, 's1', 'dismiss');

      expect(result).toEqual({ ok: true });
      expect(db.transferSuggestion.updateMany).toHaveBeenCalledTimes(1);
      expect(db.transferSuggestion.updateMany).toHaveBeenCalledWith({
        where: { id: 's1', userId: USER, status: 'pending' },
        data: { status: 'dismissed', resolvedAt: NOW },
      });
      expect(db.transaction.updateMany).toHaveBeenCalledTimes(1);
      expect(db.transaction.updateMany).toHaveBeenCalledWith({
        where: { userId: USER, id: { in: ['e1', 'i1'] } },
        data: { detectionLockedAt: NOW },
      });
    });

    it('dismiss de sugestão que deixou de ser pendente (corrida) devolve notFound e não trava nada', async () => {
      db.transferSuggestion.findFirst.mockResolvedValue(pair);
      db.transferSuggestion.updateMany.mockResolvedValue({ count: 0 });

      expect(await service.resolveSuggestion(USER, 's1', 'dismiss')).toEqual({ notFound: true });
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
    });

    it('accept com a entrada apagada (count 0) devolve conflict e não resolve a sugestão', async () => {
      db.transferSuggestion.findFirst.mockResolvedValue(pair);
      db.transaction.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });

      expect(await service.resolveSuggestion(USER, 's1', 'accept')).toEqual({ conflict: true });
      expect(db.transferSuggestion.update).not.toHaveBeenCalled();
      expect(db.transferSuggestion.updateMany).not.toHaveBeenCalled();
    });

    it('accept com a saída já pareada em outro lugar devolve conflict', async () => {
      db.transferSuggestion.findFirst.mockResolvedValue(pair);
      db.transaction.updateMany.mockResolvedValueOnce({ count: 0 });

      expect(await service.resolveSuggestion(USER, 's1', 'accept')).toEqual({ conflict: true });
      expect(db.transaction.updateMany.mock.calls[0][0].where).toMatchObject({
        id: 'e1',
        excludedFromTotals: false,
        pairedTransactionId: null,
        transferGroupId: null,
      });
      expect(db.transferSuggestion.update).not.toHaveBeenCalled();
    });

    it('accept duplo: a segunda chamada não acha sugestão pendente → notFound', async () => {
      db.transferSuggestion.findFirst.mockResolvedValueOnce(pair).mockResolvedValueOnce(null);
      expect(await service.resolveSuggestion(USER, 's1', 'accept')).toEqual({ ok: true });
      expect(await service.resolveSuggestion(USER, 's1', 'accept')).toEqual({ notFound: true });
      expect(db.transferSuggestion.update).toHaveBeenCalledTimes(1);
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
            data: { excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null, detectionLockedAt: NOW },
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

      expect(db.transaction.updateMany.mock.calls.map(([args]) => args.where.id)).toEqual([{ notIn: ['e1'] }, 'e1']);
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

  describe('releasePartners (remoção que não é decisão do usuário)', () => {
    it('solta só as parceiras fora do lote: sem lock e sem dismissal', async () => {
      await service.releasePartners(USER, ['e1', 'e2']);

      expect(db.transaction.updateMany).toHaveBeenCalledTimes(1);
      expect(db.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          userId: USER,
          pairedTransactionId: { in: ['e1', 'e2'] },
          id: { notIn: ['e1', 'e2'] },
          transferGroupId: null,
          exclusionReason: { in: ['own_transfer', 'bill_payment'] },
        },
        data: { excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null },
      });
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(db.transferSuggestion.upsert).not.toHaveBeenCalled();
      expect(db.transferSuggestion.create).not.toHaveBeenCalled();
      expect(db.transferSuggestion.update).not.toHaveBeenCalled();
      expect(db.transferSuggestion.updateMany).not.toHaveBeenCalled();
    });

    it('usa o client recebido (transação do chamador)', async () => {
      const client = { transaction: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) } };
      await service.releasePartners(USER, ['e1'], client as never);
      expect(client.transaction.updateMany).toHaveBeenCalledTimes(1);
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
    });

    it('lista vazia não consulta o banco', async () => {
      await service.releasePartners(USER, []);
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('undo', () => {
    const detectionReasons = { in: ['own_transfer', 'bill_payment'] };

    it('reverte excludedFromTotals, exclusionReason e pairedTransactionId dos ids informados', async () => {
      db.transaction.findMany.mockResolvedValue([
        { id: 'e1', pairedTransactionId: 'i1' },
        { id: 'i1', pairedTransactionId: 'e1' },
      ]);
      await service.undo(USER, ['e1', 'i1']);

      expect(db.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER, id: { in: ['e1', 'i1'] }, transferGroupId: null, exclusionReason: detectionReasons },
        }),
      );
      expect(db.transaction.updateMany).toHaveBeenCalledTimes(1);
      expect(db.transaction.updateMany).toHaveBeenCalledWith({
        where: { userId: USER, id: { in: ['e1', 'i1'] }, transferGroupId: null, exclusionReason: detectionReasons },
        data: { excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null },
      });
    });

    it('limpa também a parceira de cada id informado', async () => {
      db.transaction.findMany.mockResolvedValue([{ id: 'e1', pairedTransactionId: 'i1' }]);
      await service.undo(USER, ['e1']);

      expect(db.transaction.updateMany).toHaveBeenCalledTimes(2);
      expect(db.transaction.updateMany).toHaveBeenLastCalledWith({
        where: {
          userId: USER,
          id: { in: ['i1'] },
          pairedTransactionId: { in: ['e1'] },
          transferGroupId: null,
          exclusionReason: detectionReasons,
        },
        data: { excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null },
      });
    });

    it('pula linha que o usuário marcou como manual depois da rodada (e a parceira dela)', async () => {
      db.transaction.findMany.mockResolvedValue([]); // o filtro de motivo exclui a linha manual
      await service.undo(USER, ['e1']);
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
    });

    it('com lista vazia não consulta o banco', async () => {
      await service.undo(USER, []);
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(db.transaction.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('palavra do usuário vale por transação', () => {
    type Row = Record<string, unknown>;
    let rows: Row[];

    const matches = (row: Row, where: Row): boolean =>
      Object.entries(where).every(([key, cond]) => {
        if (key === 'OR') return (cond as Row[]).some((w) => matches(row, w));
        const value = row[key] ?? null;
        if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
          const c = cond as Row;
          if ('in' in c) return (c.in as unknown[]).includes(value);
          if ('notIn' in c) return !(c.notIn as unknown[]).includes(value);
          if ('not' in c) return value !== c.not;
          if ('gte' in c) return value instanceof Date && value >= (c.gte as Date);
        }
        return value === cond;
      });

    beforeEach(() => {
      db.transaction.findMany.mockImplementation(async ({ where }: { where: Row }) =>
        rows.filter((r) => matches(r, where)),
      );
      db.transaction.findFirst.mockImplementation(async ({ where }: { where: Row }) =>
        rows.find((r) => matches(r, where)) ?? null,
      );
      db.transaction.updateMany.mockImplementation(async ({ where, data }: { where: Row; data: Row }) => {
        const hit = rows.filter((r) => matches(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      });
    });

    const row = (base: ReturnType<typeof tx>, extra: Row = {}): Row => ({
      userId: USER,
      excludedFromTotals: false,
      transferGroupId: null,
      pairedTransactionId: null,
      exclusionReason: null,
      detectionLockedAt: null,
      offsetAmount: 0,
      ...base,
      ...extra,
    });
    const transferText = (id: string, accountId: string, type: 'expense' | 'income', date = '2026-11-10') =>
      row(tx(id, accountId, type, 80, date, type === 'expense' ? 'Transferência enviada' : 'Transferência recebida'));

    it('desfazer entrada sem parceira e rodar a detecção não a marca de novo', async () => {
      rows = [
        row(tx('e1', 'a-bank', 'expense', 80, '2026-11-10', 'Transferência enviada')),
        row(tx('i1', 'a-card', 'income', 80, '2026-11-10', 'Transferência recebida'), {
          excludedFromTotals: true,
          exclusionReason: 'own_transfer',
        }),
      ];
      await service.unflagPair(USER, 'i1');
      const report = await service.detectForUser(USER, { apply: true });

      expect(report.autoPairs).toEqual([]);
      expect(report.suggestedPairs).toEqual([]);
      expect(rows.find((r) => r.id === 'i1')).toMatchObject({ excludedFromTotals: false, detectionLockedAt: NOW });
      expect(rows.find((r) => r.id === 'e1')).toMatchObject({ excludedFromTotals: false });
    });

    it('saída desfeita não é marcada nem sugerida quando chega nova parceira', async () => {
      rows = [
        transferText('e1', 'a-bank', 'expense'),
        { ...transferText('i0', 'a-card', 'income'), excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'e1' },
      ];
      rows[0] = { ...rows[0], excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'i0' };
      await service.unflagPair(USER, 'e1');
      rows.push(transferText('i1', 'a-card', 'income', '2026-11-11'));

      const report = await service.detectForUser(USER, { apply: true });
      expect(report.autoPairs).toEqual([]);
      expect(report.suggestedPairs).toEqual([]);
      expect(rows.find((r) => r.id === 'i1')).toMatchObject({ excludedFromTotals: false });
    });

    it('par desfeito e entrada duplicada por reimportação (i2) não pareia com e1', async () => {
      rows = [
        { ...transferText('e1', 'a-bank', 'expense'), excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'i1' },
        { ...transferText('i1', 'a-card', 'income'), excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'e1' },
      ];
      await service.unflagPair(USER, 'e1');
      rows = rows.filter((r) => r.id !== 'i1');
      rows.push(transferText('i2', 'a-card', 'income'));

      const report = await service.detectForUser(USER, { apply: true });
      expect(report.autoPairs).toEqual([]);
      expect(rows.find((r) => r.id === 'e1')).toMatchObject({ excludedFromTotals: false, pairedTransactionId: null });
    });

    it('recusar um self_pix trava a saída e uma parceira posterior não a pareia', async () => {
      rows = [row(tx('e1', 'a-bank', 'expense', 80, '2026-11-10', 'Pix enviado - DES Maria Silva'))];
      db.transferSuggestion.findFirst.mockResolvedValue({
        id: 's1', userId: USER, kind: 'self_pix', expenseId: 'e1', incomeId: null, reason: 'own_transfer',
      });
      await service.resolveSuggestion(USER, 's1', 'dismiss');
      rows.push(row(tx('i1', 'a-card', 'income', 80, '2026-11-10', 'Pix recebido')));

      const report = await service.detectForUser(USER, { apply: true });
      expect(report.autoPairs).toEqual([]);
      expect(report.suggestedPairs).toEqual([]);
      expect(report.selfPix).toEqual([]);
      expect(rows.find((r) => r.id === 'e1')).toMatchObject({ detectionLockedAt: NOW, excludedFromTotals: false });
    });

    it('recusar (e1,i1) e depois aceitar (e1,i2) funciona e destrava e1', async () => {
      rows = [
        row(tx('e1', 'a-bank', 'expense', 80, '2026-11-10', 'Saque')),
        row(tx('i1', 'a-card', 'income', 80, '2026-11-10', 'Credito')),
        row(tx('i2', 'a-card', 'income', 80, '2026-11-11', 'Credito')),
      ];
      const suggestion = (id: string, incomeId: string) => ({
        id, userId: USER, kind: 'pair', expenseId: 'e1', incomeId, reason: 'own_transfer',
      });
      db.transferSuggestion.findFirst.mockResolvedValueOnce(suggestion('s1', 'i1')).mockResolvedValueOnce(suggestion('s2', 'i2'));

      expect(await service.resolveSuggestion(USER, 's1', 'dismiss')).toEqual({ ok: true });
      expect(rows[0]).toMatchObject({ detectionLockedAt: NOW });
      expect(await service.resolveSuggestion(USER, 's2', 'accept')).toEqual({ ok: true });

      expect(rows[0]).toMatchObject({ excludedFromTotals: true, pairedTransactionId: 'i2', detectionLockedAt: null });
      expect(rows[2]).toMatchObject({ excludedFromTotals: true, pairedTransactionId: 'e1' });
      expect(rows[1]).toMatchObject({ excludedFromTotals: false, detectionLockedAt: NOW });
    });

    it('aceitar com uma ponta já excluída continua devolvendo conflict', async () => {
      rows = [
        row(tx('e1', 'a-bank', 'expense', 80, '2026-11-10', 'Saque'), { excludedFromTotals: true, pairedTransactionId: 'x9' }),
        row(tx('i2', 'a-card', 'income', 80, '2026-11-11', 'Credito')),
      ];
      db.transferSuggestion.findFirst.mockResolvedValue({
        id: 's2', userId: USER, kind: 'pair', expenseId: 'e1', incomeId: 'i2', reason: 'own_transfer',
      });
      expect(await service.resolveSuggestion(USER, 's2', 'accept')).toEqual({ conflict: true });
    });

    describe('ponta que já está fora dos totais', () => {
      const excluded = (base: ReturnType<typeof tx>, extra: Row = {}) => row(base, { excludedFromTotals: true, exclusionReason: 'bill_payment', ...extra });
      const debit = () => row(tx('e1', 'a-bank', 'expense', 80, '2026-11-12', 'GASTOS CARTAO DE CREDITO - DOCTO: 1'));
      const credit = (extra: Row = {}) => excluded(tx('i1', 'a-card', 'income', 80, '2026-11-10', 'PAGTO. POR DEB EM C/C'), extra);

      it('marca só a linha que ainda conta e não toca na outra', async () => {
        rows = [debit(), credit()];
        const before = { ...rows[1] };

        const report = await service.detectForUser(USER, { apply: true });

        expect(report.autoPairs).toEqual([expect.objectContaining({ reason: 'bill_payment', markId: 'e1' })]);
        expect(report.changedTransactionIds).toEqual(['e1']);
        expect(rows[0]).toMatchObject({ excludedFromTotals: true, exclusionReason: 'bill_payment', pairedTransactionId: 'i1' });
        expect(rows[1]).toEqual(before);
      });

      it('a mesma ponta excluída não serve para uma segunda linha', async () => {
        rows = [debit(), credit()];
        await service.detectForUser(USER, { apply: true });
        rows.push(row(tx('e2', 'a-bank', 'expense', 80, '2026-11-12', 'GASTOS CARTAO DE CREDITO - DOCTO: 2')));

        const report = await service.detectForUser(USER, { apply: true });

        expect(report.changedTransactionIds).toEqual([]);
        expect(rows[2]).toMatchObject({ excludedFromTotals: false });
      });

      it('investimento, aporte e ajuste de saldo excluídos não servem de referência', async () => {
        for (const extra of [{ exclusionReason: 'investment' }, { goalContributionId: 'g1' }, { investmentMovementId: 'm1' }, { transferGroupId: 't1' }]) {
          rows = [debit(), credit(extra)];
          expect((await service.detectForUser(USER)).autoPairs).toEqual([]);
        }
      });

      it('desfazer pela linha marcada não devolve aos totais a que o banco tinha excluído', async () => {
        rows = [debit(), credit()];
        await service.detectForUser(USER, { apply: true });

        await service.unflagPair(USER, 'e1');

        expect(rows[0]).toMatchObject({ excludedFromTotals: false, pairedTransactionId: null, detectionLockedAt: NOW });
        expect(rows[1]).toMatchObject({ excludedFromTotals: true, exclusionReason: 'bill_payment', detectionLockedAt: null });
        expect((await service.detectForUser(USER, { apply: true })).changedTransactionIds).toEqual([]);
      });

      it('devolver aos totais a ponta de referência solta quem dependia dela', async () => {
        rows = [debit(), credit()];
        await service.detectForUser(USER, { apply: true });

        await service.unflagPair(USER, 'i1');

        expect(rows[0]).toMatchObject({ excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null });
        expect(rows[1]).toMatchObject({ excludedFromTotals: false, detectionLockedAt: NOW });
      });

      it('o undo do backfill também só reverte a linha marcada', async () => {
        rows = [debit(), credit()];
        const { changedTransactionIds } = await service.detectForUser(USER, { apply: true });
        await service.undo(USER, changedTransactionIds);
        expect(rows.map((r) => r.excludedFromTotals)).toEqual([false, true]);
      });

      it('na dúvida vira sugestão: aparece na lista e o aceite marca só a que conta', async () => {
        rows = [debit(), row(tx('e2', 'a-bank', 'expense', 80, '2026-11-11', 'GASTOS CARTAO DE CREDITO - DOCTO: 2')), credit()];
        const report = await service.detectForUser(USER, { apply: true });
        expect(report.autoPairs).toEqual([]);
        expect(report.suggestedPairs.map((p) => p.markId).sort()).toEqual(['e1', 'e2']);

        const suggestion = { id: 's1', userId: USER, kind: 'pair', expenseId: 'e1', incomeId: 'i1', reason: 'bill_payment' };
        db.transferSuggestion.findMany.mockResolvedValue([{ ...suggestion, createdAt: NOW }]);
        db.transferSuggestion.findFirst.mockResolvedValue(suggestion);
        expect(await service.listPendingSuggestions(USER)).toHaveLength(1);

        expect(await service.resolveSuggestion(USER, 's1', 'accept')).toEqual({ ok: true });

        expect(rows[0]).toMatchObject({ excludedFromTotals: true, pairedTransactionId: 'i1' });
        expect(rows[2]).toMatchObject({ exclusionReason: 'bill_payment', pairedTransactionId: null });
        // Agora os dois lados estão fora: não há mais o que decidir.
        expect(await service.listPendingSuggestions(USER)).toEqual([]);
      });

      it('se a referência voltou aos totais no meio do caminho, nada é marcado', async () => {
        rows = [debit(), credit()];
        db.transaction.findFirst.mockResolvedValue(null);
        await expect(service.detectForUser(USER, { apply: true })).rejects.toThrow();
      });
    });

    it('linha contada com ponteiro pairedTransactionId velho não é carregada como candidata', async () => {
      rows = [
        row(tx('e1', 'a-bank', 'expense', 80, '2026-11-10', 'Transferência enviada'), { pairedTransactionId: 'velho' }),
        row(tx('i1', 'a-card', 'income', 80, '2026-11-10', 'Transferência recebida')),
      ];
      const report = await service.detectForUser(USER, { apply: true });
      expect(report.autoPairs).toEqual([]);
      expect(rows[1]).toMatchObject({ excludedFromTotals: false });
    });

    it('candidata precisa estar confirmed (pending/review não pareia)', async () => {
      rows = [
        transferText('e1', 'a-bank', 'expense'),
        { ...transferText('i1', 'a-card', 'income'), status: 'pending' },
      ];
      const report = await service.detectForUser(USER, { apply: true });
      expect(report.autoPairs).toEqual([]);
      expect(report.suggestedPairs).toEqual([]);
    });

    it('releasePartners devolve a parceira aos totais sem travar a detecção dela', async () => {
      rows = [
        { ...transferText('e1', 'a-bank', 'expense'), excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'i1' },
        { ...transferText('i1', 'a-card', 'income'), excludedFromTotals: true, exclusionReason: 'own_transfer', pairedTransactionId: 'e1' },
        { ...transferText('m1', 'a-card', 'income'), excludedFromTotals: true, exclusionReason: 'manual', pairedTransactionId: 'e1' },
      ];
      await service.releasePartners(USER, ['e1']);

      expect(rows[1]).toMatchObject({ excludedFromTotals: false, exclusionReason: null, pairedTransactionId: null, detectionLockedAt: null });
      // A palavra do usuário (manual) fica; a linha que vai ser apagada não é tocada.
      expect(rows[2]).toMatchObject({ excludedFromTotals: true, exclusionReason: 'manual' });
      expect(rows[0]).toMatchObject({ excludedFromTotals: true, pairedTransactionId: 'i1' });
    });

    describe('janela deslizante não transforma sugestão ambígua em automático (C1)', () => {
      let suggestions: Row[];
      // NOW = 2026-11-19: sinceDays 9 => desde 2026-11-10 (dia 0); sinceDays 8 => desde 2026-11-11 (dia 1).
      const E = () => row(tx('e', 'a-bank', 'expense', 500, '2026-11-11', 'Transferência enviada'));
      const I1 = () => row(tx('i1', 'a-card', 'income', 500, '2026-11-10', 'Pix recebido'));
      const I2 = () => row(tx('i2', 'a-card', 'income', 500, '2026-11-12', 'Pix recebido'));

      beforeEach(() => {
        suggestions = [];
        let seq = 0;
        db.transferSuggestion.findMany.mockImplementation(async ({ where }: { where: Row }) =>
          suggestions.filter((s) => matches(s, where)),
        );
        db.transferSuggestion.findFirst.mockImplementation(async ({ where }: { where: Row }) =>
          suggestions.find((s) => matches(s, where)) ?? null,
        );
        db.transferSuggestion.upsert.mockImplementation(
          async ({ where, create }: { where: { expenseId_incomeId: Row }; create: Row }) => {
            const found = suggestions.find((s) => matches(s, where.expenseId_incomeId));
            if (found) return found;
            seq += 1;
            const created = { id: `s${seq}`, status: 'pending', ...create };
            suggestions.push(created);
            return created;
          },
        );
        db.transferSuggestion.updateMany.mockImplementation(async ({ where, data }: { where: Row; data: Row }) => {
          const hit = suggestions.filter((s) => matches(s, where));
          hit.forEach((s) => Object.assign(s, data));
          return { count: hit.length };
        });
      });

      it('duas rodadas com since diferente: a segunda não marca nem aceita as sugestões pendentes', async () => {
        rows = [E(), I1(), I2()];
        const first = await service.detectForUser(USER, { apply: true, sinceDays: 9 });
        expect(first.autoPairs).toEqual([]);
        expect(suggestions.map((s) => [s.incomeId, s.status]).sort()).toEqual([
          ['i1', 'pending'],
          ['i2', 'pending'],
        ]);

        const second = await service.detectForUser(USER, { apply: true, sinceDays: 8 });
        expect(second.autoPairs).toEqual([]);
        expect(second.changedTransactionIds).toEqual([]);
        expect(rows.every((r) => r.excludedFromTotals === false)).toBe(true);
        expect(suggestions.map((s) => s.status)).toEqual(['pending', 'pending']);
      });

      it('corrida: recusar logo depois da rodada que desliza a janela continua funcionando', async () => {
        rows = [E(), I1(), I2()];
        await service.detectForUser(USER, { apply: true, sinceDays: 9 });
        await service.detectForUser(USER, { apply: true, sinceDays: 8 });

        const target = suggestions.find((s) => s.incomeId === 'i1') as Row;
        expect(await service.resolveSuggestion(USER, target.id as string, 'dismiss')).toEqual({ ok: true });
        expect(target.status).toBe('dismissed');
        expect(rows.find((r) => r.id === 'e')).toMatchObject({ excludedFromTotals: false, detectionLockedAt: NOW });
      });

      it('grau calculado com a vizinhança inteira: perna fora da janela ainda conta na ambiguidade', async () => {
        rows = [E(), I1(), I2()];
        const report = await service.detectForUser(USER, { sinceDays: 8 });
        expect(report.autoPairs).toEqual([]);
        expect(report.suggestedPairs.map((p) => p.income.id).sort()).toEqual(['i1', 'i2']);
      });

      it('grau da perna de fora também é exato: entrada fora da janela que casa com outra saída mais antiga', async () => {
        // e (dia 1, na janela) x i1 (dia 0); i1 também casa com e0 (dia -2). i1 tem grau 2 => sugestão.
        rows = [
          row(tx('e', 'a-bank', 'expense', 500, '2026-11-11', 'Transferência enviada')),
          row(tx('i1', 'a-card', 'income', 500, '2026-11-09', 'Pix recebido')),
          row(tx('e0', 'a-bank', 'expense', 500, '2026-11-07', 'Saque')),
        ];
        const report = await service.detectForUser(USER, { sinceDays: 8 });
        expect(report.autoPairs).toEqual([]);
        expect(report.suggestedPairs.map((p) => p.expense.id)).toEqual(['e']);
      });

      it('par com as duas pernas fora da janela não é aplicado nem sugerido', async () => {
        rows = [
          row(tx('e', 'a-bank', 'expense', 500, '2026-11-09', 'Transferência enviada')),
          row(tx('i', 'a-card', 'income', 500, '2026-11-09', 'Transferência recebida')),
        ];
        const report = await service.detectForUser(USER, { apply: true, sinceDays: 8 });
        expect(report.autoPairs).toEqual([]);
        expect(report.suggestedPairs).toEqual([]);
        expect(rows.every((r) => r.excludedFromTotals === false)).toBe(true);
      });

      it('auto-par que toca perna de sugestão pendente vira sugestão (sem marcar)', async () => {
        // A outra entrada (i1) sumiu (apagada pelo banco); a sugestão e-i1 velha ainda está pendente.
        rows = [E(), I2()];
        suggestions = [
          { id: 'old', userId: USER, kind: 'pair', status: 'pending', expenseId: 'e', incomeId: 'i1', reason: 'own_transfer' },
        ];
        const report = await service.detectForUser(USER, { apply: true });
        expect(report.autoPairs).toEqual([]);
        expect(report.suggestedPairs.map((p) => p.income.id)).toEqual(['i2']);
        expect(rows.every((r) => r.excludedFromTotals === false)).toBe(true);
        expect(suggestions.find((s) => s.id === 'old')).toMatchObject({ status: 'pending' });
        expect(suggestions.find((s) => s.incomeId === 'i2')).toMatchObject({ status: 'pending' });
      });
    });
  });
});

describe('TransferDetectionService.listPendingSuggestions', () => {
  const service = new TransferDetectionService({ now: () => NOW });

  beforeEach(() => jest.resetAllMocks());

  it('junta as transacoes e contas, pula pernas que sumiram ou ja sairam dos totais, sem dados do titular', async () => {
    db.transferSuggestion.findMany.mockResolvedValue([
      { id: 's1', kind: 'pair', reason: 'own_transfer', expenseId: 'e1', incomeId: 'i1', createdAt: NOW },
      { id: 's2', kind: 'self_pix', reason: 'own_transfer', expenseId: 'e2', incomeId: null, createdAt: NOW },
      { id: 's3', kind: 'pair', reason: 'own_transfer', expenseId: 'gone', incomeId: 'i1', createdAt: NOW },
      { id: 's4', kind: 'pair', reason: 'own_transfer', expenseId: 'e1', incomeId: 'excluded', createdAt: NOW },
    ]);
    db.transaction.findMany.mockResolvedValue([
      tx('e1', 'a-bank', 'expense', 150.5, '2026-11-10', 'PIX'),
      tx('i1', 'a-card', 'income', 150.5, '2026-11-10', 'Pagamento'),
      tx('e2', 'a-bank', 'expense', 20, '2026-11-11', 'PIX MARIA'),
    ]);
    db.account.findMany.mockResolvedValue(accounts);

    const result = await service.listPendingSuggestions(USER);

    expect(db.transferSuggestion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: USER, status: 'pending' } }),
    );
    expect(db.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ userId: USER, OR: [{ excludedFromTotals: false, offsetAmount: 0 }, expect.objectContaining({ excludedFromTotals: true })] }) }),
    );
    expect(result).toEqual([
      {
        id: 's1',
        kind: 'pair',
        reason: 'own_transfer',
        expense: { id: 'e1', date: '2026-11-10', amount: 150.5, description: 'PIX', accountName: 'Itau' },
        income: { id: 'i1', date: '2026-11-10', amount: 150.5, description: 'Pagamento', accountName: 'Cartao' },
      },
      {
        id: 's2',
        kind: 'self_pix',
        reason: 'own_transfer',
        expense: { id: 'e2', date: '2026-11-11', amount: 20, description: 'PIX MARIA', accountName: 'Itau' },
        income: null,
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('Maria Silva');
  });

  it('nao consulta transacoes quando nao ha sugestoes', async () => {
    db.transferSuggestion.findMany.mockResolvedValue([]);
    expect(await service.listPendingSuggestions(USER)).toEqual([]);
    expect(db.transaction.findMany).not.toHaveBeenCalled();
  });
});
