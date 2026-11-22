// O ajuste roda dentro de um $transaction com advisory lock (TX-09): o `tx` do mock reaproveita os mesmos
// jest.fn, entao os testes seguem olhando `db.transaction.*`; `executeRaw` registra o lock.
jest.mock('../../lib/prisma', () => {
  const executeRaw = jest.fn();
  const transaction = { findMany: jest.fn(), create: jest.fn() };
  const prisma = {
    account: { findUnique: jest.fn(), create: jest.fn(), count: jest.fn() },
    transaction,
    $executeRaw: executeRaw,
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({ $executeRaw: executeRaw, transaction }));
  return { prisma };
});

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

jest.mock('../../lib/account-ownership', () => ({
  assertInstitutionOwnedBy: jest.fn().mockResolvedValue(undefined),
}));

import { prisma } from '../../lib/prisma';
import { AccountService } from './account.service';

const INSTITUTION_ID = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-11-20T15:00:00.000Z');
const service = new AccountService(() => NOW);

const db = prisma as unknown as {
  account: { findUnique: jest.Mock; create: jest.Mock };
  transaction: { findMany: jest.Mock; create: jest.Mock };
};

const baseAccount = (overrides: Record<string, unknown> = {}) => ({
  id: 'acc-1',
  userId: 'user-1',
  name: 'Conta Itau',
  type: 'checking',
  institutionName: null,
  institutionId: INSTITUTION_ID,
  institution: null,
  color: null,
  initialBalance: '0',
  sharedWithFamily: false,
  archivedAt: null,
  source: 'manual',
  externalId: null,
  connectionId: null,
  providerBalance: null,
  providerBalanceAt: null,
  creditLimit: null,
  availableCreditLimit: null,
  closeDate: null,
  dueDate: null,
  lastFour: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

beforeEach(() => {
  jest.resetAllMocks();
  db.transaction.create.mockResolvedValue({ id: 'tx-adj' });
  (prisma.$transaction as unknown as jest.Mock).mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn({ $executeRaw: prisma.$executeRaw, transaction: prisma.transaction }),
  );
});

describe('AccountService.adjustBalance', () => {
  it('cria um ajuste de entrada quando o saldo informado e maior que o calculado', async () => {
    db.account.findUnique.mockResolvedValue(baseAccount());
    db.transaction.findMany.mockResolvedValue([{ type: 'income', amount: '100.00' }]);

    const result = await service.adjustBalance('user-1', 'acc-1', { balance: 250, date: '2026-11-20' });

    expect(result).toEqual({ adjusted: true, balance: 250, transactionId: 'tx-adj' });
    expect(db.transaction.create).toHaveBeenCalledTimes(1);
    expect(db.transaction.create.mock.calls[0][0].data).toMatchObject({
      userId: 'user-1',
      accountId: 'acc-1',
      type: 'income',
      amount: 150,
      description: 'Ajuste de saldo',
      status: 'confirmed',
      // Mexe no saldo, mas nao e receita nem gasto: fica fora dos totais.
      excludedFromTotals: true,
      exclusionReason: 'balance_adjustment',
      transactionDate: new Date('2026-11-20'),
      billingDate: new Date('2026-11-20'),
    });
  });

  // TX-09: ler as transacoes, calcular a diferenca e criar sem trava deixava dois POSTs simultaneos
  // calcularem o mesmo delta e lancarem o ajuste em dobro.
  it('le, calcula e cria dentro de uma transacao, depois de pegar o lock da conta (TX-09)', async () => {
    db.account.findUnique.mockResolvedValue(baseAccount());
    const order: string[] = [];
    (prisma.$executeRaw as unknown as jest.Mock).mockImplementation(async (strings: TemplateStringsArray, key: string) => {
      order.push(`lock:${strings.join('?')}:${key}`);
    });
    db.transaction.findMany.mockImplementation(async () => { order.push('read'); return []; });
    db.transaction.create.mockImplementation(async () => { order.push('create'); return { id: 'tx-adj' }; });

    await service.adjustBalance('user-1', 'acc-1', { balance: 10 });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['lock:SELECT pg_advisory_xact_lock(hashtext(?)):balance-adjustment:acc-1', 'read', 'create']);
  });

  it('cria um ajuste de saida quando o saldo informado e menor que o calculado', async () => {
    db.account.findUnique.mockResolvedValue(baseAccount());
    db.transaction.findMany.mockResolvedValue([{ type: 'income', amount: '500' }, { type: 'expense', amount: '120.50' }]);

    const result = await service.adjustBalance('user-1', 'acc-1', { balance: 300 });

    expect(result).toMatchObject({ adjusted: true, balance: 300 });
    expect(db.transaction.create.mock.calls[0][0].data).toMatchObject({ type: 'expense', amount: 79.5 });
  });

  it('sem data informada usa o dia de hoje', async () => {
    db.account.findUnique.mockResolvedValue(baseAccount());
    db.transaction.findMany.mockResolvedValue([]);

    await service.adjustBalance('user-1', 'acc-1', { balance: 10 });

    expect(db.transaction.create.mock.calls[0][0].data.transactionDate).toEqual(new Date('2026-11-20'));
  });

  it('nao cria nada quando o saldo ja confere', async () => {
    db.account.findUnique.mockResolvedValue(baseAccount());
    db.transaction.findMany.mockResolvedValue([{ type: 'income', amount: '100' }]);

    const result = await service.adjustBalance('user-1', 'acc-1', { balance: 100 });

    expect(result).toEqual({ adjusted: false, balance: 100, transactionId: null });
    expect(db.transaction.create).not.toHaveBeenCalled();
  });

  it('nao inventa diferenca por erro de ponto flutuante (0,1 + 0,2 = 0,3)', async () => {
    db.account.findUnique.mockResolvedValue(baseAccount());
    db.transaction.findMany.mockResolvedValue([{ type: 'income', amount: '0.1' }, { type: 'income', amount: '0.2' }]);

    const result = await service.adjustBalance('user-1', 'acc-1', { balance: 0.3 });

    expect(result).toMatchObject({ adjusted: false });
    expect(db.transaction.create).not.toHaveBeenCalled();
  });

  it('conta o saldo inicial das contas antigas', async () => {
    db.account.findUnique.mockResolvedValue(baseAccount({ initialBalance: '100' }));
    db.transaction.findMany.mockResolvedValue([]);

    const result = await service.adjustBalance('user-1', 'acc-1', { balance: 100 });

    expect(result).toMatchObject({ adjusted: false, balance: 100 });
  });

  it('aceita saldo negativo (cheque especial)', async () => {
    db.account.findUnique.mockResolvedValue(baseAccount());
    db.transaction.findMany.mockResolvedValue([]);

    await service.adjustBalance('user-1', 'acc-1', { balance: -50 });

    expect(db.transaction.create.mock.calls[0][0].data).toMatchObject({ type: 'expense', amount: 50 });
  });

  it('so soma as transacoes confirmadas da propria conta do usuario', async () => {
    db.account.findUnique.mockResolvedValue(baseAccount());
    db.transaction.findMany.mockResolvedValue([]);

    await service.adjustBalance('user-1', 'acc-1', { balance: 10 });

    expect(db.account.findUnique.mock.calls[0][0].where).toMatchObject({ id: 'acc-1', userId: 'user-1' });
    expect(db.transaction.findMany.mock.calls[0][0].where).toMatchObject({
      userId: 'user-1',
      accountId: 'acc-1',
      status: 'confirmed',
    });
  });

  it('devolve notFound para conta de outro usuario ou inexistente', async () => {
    db.account.findUnique.mockResolvedValue(null);

    expect(await service.adjustBalance('user-1', 'acc-x', { balance: 10 })).toEqual({ notFound: true });
    expect(db.transaction.create).not.toHaveBeenCalled();
  });

  it.each([
    ['conectada ao banco (o saldo vem do banco)', { source: 'open_finance', providerBalance: '10' }, 'connected'],
    ['cartao de credito (saldo e divida)', { type: 'credit_card' }, 'credit_card'],
    ['arquivada', { archivedAt: new Date() }, 'archived'],
  ])('recusa ajustar conta %s', async (_label, overrides, reason) => {
    db.account.findUnique.mockResolvedValue(baseAccount(overrides));

    expect(await service.adjustBalance('user-1', 'acc-1', { balance: 10 })).toEqual({ notAdjustable: reason });
    expect(db.transaction.create).not.toHaveBeenCalled();
  });
});

describe('AccountService.create com saldo informado', () => {
  const body = { name: 'Conta Itau', type: 'checking' as const, institutionId: INSTITUTION_ID, sharedWithFamily: false };
  const getFeatureLimit = jest.requireMock('../../lib/billing-service.client').billingFeatureGateClient.getFeatureLimit as jest.Mock;

  beforeEach(() => {
    getFeatureLimit.mockResolvedValue(undefined);
    db.account.create.mockResolvedValue(baseAccount());
  });

  it('grava o saldo como um ajuste na mesma criacao, sem mexer no saldo inicial', async () => {
    await service.create('user-1', { ...body, openingBalance: 1500.5 });

    const data = db.account.create.mock.calls[0][0].data;
    expect(data.initialBalance).toBe(0);
    expect(data.transactions.create).toMatchObject({
      userId: 'user-1',
      type: 'income',
      amount: 1500.5,
      description: 'Ajuste de saldo',
      status: 'confirmed',
      excludedFromTotals: true,
      exclusionReason: 'balance_adjustment',
    });
  });

  it('saldo negativo vira ajuste de saida', async () => {
    await service.create('user-1', { ...body, openingBalance: -200 });

    expect(db.account.create.mock.calls[0][0].data.transactions.create).toMatchObject({ type: 'expense', amount: 200 });
  });

  it.each([[undefined], [0]])('saldo %p nao cria ajuste (a conta nasce zerada como antes)', async (openingBalance) => {
    await service.create('user-1', { ...body, openingBalance });

    expect(db.account.create.mock.calls[0][0].data.transactions).toBeUndefined();
  });

  it('recusa saldo informado em cartao de credito', async () => {
    const result = await service.create('user-1', { ...body, type: 'credit_card', openingBalance: 100 });

    expect(result).toEqual({ invalidOpeningBalance: true });
    expect(db.account.create).not.toHaveBeenCalled();
  });
});
