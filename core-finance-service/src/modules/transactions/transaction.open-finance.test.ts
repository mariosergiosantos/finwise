jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: { findFirst: jest.fn(), update: jest.fn(), delete: jest.fn(), findMany: jest.fn() },
    account: { findMany: jest.fn() },
  },
}));

jest.mock('../transfer-detection/transfer-detection.service', () => ({
  transferDetectionService: { unflagPair: jest.fn() },
}));

jest.mock('../../lib/account-ownership', () => ({
  assertAccountsOwnedBy: jest.fn(),
}));

import { prisma } from '../../lib/prisma';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { TransactionService } from './transaction.service';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const connected = {
  id: 'tx-1',
  userId: 'user-1',
  source: 'open_finance',
  categoryId: 'antiga',
  amount: '75',
  type: 'expense',
  billingDate: new Date('2026-10-10'),
};

function buildService() {
  const service = new TransactionService();
  const internals = service as unknown as {
    categoryService: { findAll: jest.Mock };
    budgetAlertService: { checkUpdate: jest.Mock };
  };
  internals.categoryService = { findAll: jest.fn().mockResolvedValue([{ id: 'nova', name: 'Nova', parent_id: null }]) };
  internals.budgetAlertService = { checkUpdate: jest.fn().mockResolvedValue(undefined) };
  return service;
}

describe('TransactionService com transacoes conectadas', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    db.transaction.update.mockImplementation(async ({ data }) => ({ ...connected, ...data }));
  });

  it('descarta valor, data e descricao, que sao espelho do banco', async () => {
    db.transaction.findFirst.mockResolvedValue(connected);

    await buildService().update('tx-1', 'user-1', {
      description: 'Editada',
      amount: 1,
      transactionDate: '2020-01-01',
      billingDate: '2020-01-01',
      status: 'review',
      type: 'income',
      accountId: '11111111-1111-4111-8111-111111111111',
    } as never);

    const { data } = db.transaction.update.mock.calls[0][0];
    for (const field of ['description', 'amount', 'transactionDate', 'billingDate', 'status', 'type', 'accountId']) {
      expect(data[field]).toBeUndefined();
    }
  });

  it('trava a categoria escolhida para a sincronizacao nao sobrescrever', async () => {
    db.transaction.findFirst.mockResolvedValue(connected);

    await buildService().update('tx-1', 'user-1', { categoryId: 'nova' } as never);

    expect(db.transaction.update.mock.calls[0][0].data).toMatchObject({
      categoryId: 'nova',
      categoryLockedAt: expect.any(Date),
    });
  });

  it('marca como fora dos totais sem travar a categoria', async () => {
    db.transaction.findFirst.mockResolvedValue(connected);

    await buildService().update('tx-1', 'user-1', { excludedFromTotals: true } as never);

    const { data } = db.transaction.update.mock.calls[0][0];
    expect(data.excludedFromTotals).toBe(true);
    expect(data.exclusionReason).toBe('manual');
    expect(data.categoryLockedAt).toBeUndefined();
    expect(transferDetectionService.unflagPair).not.toHaveBeenCalled();
  });

  it('voltar para os totais limpa o motivo e trava a deteccao via unflagPair, mesmo sem par', async () => {
    db.transaction.findFirst.mockResolvedValue({ ...connected, excludedFromTotals: true, exclusionReason: 'bill_payment' });

    await buildService().update('tx-1', 'user-1', { excludedFromTotals: false } as never);

    const { data } = db.transaction.update.mock.calls[0][0];
    expect(data.excludedFromTotals).toBe(false);
    expect(data.exclusionReason).toBeNull();
    expect(transferDetectionService.unflagPair).toHaveBeenCalledWith('user-1', 'tx-1');
  });

  it('unflagPair roda ANTES de gravar a edicao', async () => {
    db.transaction.findFirst.mockResolvedValue({ ...connected, excludedFromTotals: true });

    await buildService().update('tx-1', 'user-1', { excludedFromTotals: false } as never);

    expect((transferDetectionService.unflagPair as jest.Mock).mock.invocationCallOrder[0])
      .toBeLessThan(db.transaction.update.mock.invocationCallOrder[0]);
  });

  it('unflagPair que falha aborta o update sem gravar', async () => {
    db.transaction.findFirst.mockResolvedValue({ ...connected, excludedFromTotals: true });
    (transferDetectionService.unflagPair as jest.Mock).mockRejectedValue(new Error('db'));

    await expect(buildService().update('tx-1', 'user-1', { excludedFromTotals: false } as never)).rejects.toThrow('db');
    expect(db.transaction.update).not.toHaveBeenCalled();
  });

  it('false numa transacao que ja contava nos totais nao aciona unflagPair', async () => {
    db.transaction.findFirst.mockResolvedValue({ ...connected, excludedFromTotals: false });

    await buildService().update('tx-1', 'user-1', { excludedFromTotals: false } as never);

    expect(transferDetectionService.unflagPair).not.toHaveBeenCalled();
  });

  it('a listagem devolve exclusionReason para a tela mostrar o motivo', async () => {
    db.transaction.findMany.mockResolvedValue([{ ...connected, transactionDate: new Date('2026-10-10'), exclusionReason: 'own_transfer' }]);
    (prisma as any).transaction.count = jest.fn().mockResolvedValue(1);

    const result = await buildService().list('user-1', {} as never);

    expect(result.data[0].exclusionReason).toBe('own_transfer');
  });

  it('transacao manual continua totalmente editavel e sem trava', async () => {
    db.transaction.findFirst.mockResolvedValue({ ...connected, source: 'manual' });

    await buildService().update('tx-1', 'user-1', { description: 'Editada', categoryId: 'nova' } as never);

    const { data } = db.transaction.update.mock.calls[0][0];
    expect(data.description).toBe('Editada');
    expect(data.categoryLockedAt).toBeUndefined();
  });

  it('nao exclui transacao conectada, que voltaria na proxima sincronizacao', async () => {
    db.transaction.findFirst.mockResolvedValue(connected);

    await expect(buildService().delete('tx-1', 'user-1')).resolves.toEqual({ readOnly: true });
    expect(db.transaction.delete).not.toHaveBeenCalled();
  });

  it('nao soma pagamento de fatura nas estatisticas do mes', async () => {
    db.transaction.findMany.mockResolvedValue([]);

    await buildService().stats('user-1');

    expect(db.transaction.findMany.mock.calls[0][0].where).toMatchObject({ excludedFromTotals: false });
  });
});
