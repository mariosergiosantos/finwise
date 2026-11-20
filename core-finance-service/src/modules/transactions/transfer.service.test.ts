jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findMany: jest.fn() },
    transaction: { create: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/account-ownership', () => ({
  assertAccountsOwnedBy: jest.fn().mockResolvedValue(undefined),
}));

import { assertAccountsOwnedBy } from '../../lib/account-ownership';
import { prisma } from '../../lib/prisma';
import { TransferService } from './transfer.service';
import { transferSchema } from './transaction.schema';

const service = new TransferService();

const FROM = '11111111-1111-4111-8111-111111111111';
const TO = '22222222-2222-4222-8222-222222222222';
const input = { fromAccountId: FROM, toAccountId: TO, amount: 350.5, date: '2026-11-10' };

const accounts = [
  { id: FROM, name: 'Conta Corrente', source: 'manual' },
  { id: TO, name: 'Cartão Roxo', source: 'manual' },
];

beforeEach(() => {
  jest.resetAllMocks();
  (assertAccountsOwnedBy as jest.Mock).mockResolvedValue(undefined);
  (prisma.account.findMany as jest.Mock).mockResolvedValue(accounts);
  (prisma.transaction.create as jest.Mock).mockImplementation(({ data }) => ({
    id: `t-${data.type}`,
    ...data,
    amount: String(data.amount),
  }));
  (prisma.$transaction as jest.Mock).mockImplementation((operations: unknown[]) => Promise.all(operations));
});

describe('TransferService.create', () => {
  it('cria a saída na origem e a entrada no destino, fora dos totais e ligadas pelo mesmo id', async () => {
    const result = await service.create('user-1', input);

    const [outflow, inflow] = (prisma.transaction.create as jest.Mock).mock.calls.map(([args]) => args.data);
    expect(outflow).toMatchObject({
      userId: 'user-1',
      type: 'expense',
      accountId: FROM,
      amount: 350.5,
      status: 'confirmed',
      excludedFromTotals: true,
      exclusionReason: 'own_transfer',
      description: 'Transferência para Cartão Roxo',
    });
    expect(inflow).toMatchObject({
      type: 'income',
      accountId: TO,
      excludedFromTotals: true,
      description: 'Transferência de Conta Corrente',
    });
    expect(outflow.transferGroupId).toBeTruthy();
    expect(inflow.transferGroupId).toBe(outflow.transferGroupId);
    expect(outflow.transactionDate).toEqual(new Date('2026-11-10'));
    expect(outflow.billingDate).toEqual(new Date('2026-11-10'));
    // Sem categoria: não é gasto, não entra em orçamento nem na regra 50-30-20.
    expect(outflow).not.toHaveProperty('categoryId');
    expect(result).toMatchObject({ transferGroupId: outflow.transferGroupId });
  });

  it('grava as duas pontas na mesma transação do banco', async () => {
    await service.create('user-1', input);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect((prisma.$transaction as jest.Mock).mock.calls[0][0]).toHaveLength(2);
  });

  it('inclui a observação nas duas descrições', async () => {
    await service.create('user-1', { ...input, description: 'Fatura de novembro' });

    const [outflow, inflow] = (prisma.transaction.create as jest.Mock).mock.calls.map(([args]) => args.data);
    expect(outflow.description).toBe('Transferência para Cartão Roxo · Fatura de novembro');
    expect(inflow.description).toBe('Transferência de Conta Corrente · Fatura de novembro');
  });

  it('só aceita contas do próprio usuário', async () => {
    (assertAccountsOwnedBy as jest.Mock).mockRejectedValue(Object.assign(new Error('Conta informada não encontrada.'), { statusCode: 400 }));

    await expect(service.create('user-1', input)).rejects.toMatchObject({ statusCode: 400 });
    expect(assertAccountsOwnedBy).toHaveBeenCalledWith('user-1', [FROM, TO]);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('recusa conta conectada ao banco: o saldo vem do banco e a próxima sincronização duplicaria', async () => {
    (prisma.account.findMany as jest.Mock).mockResolvedValue([accounts[0], { ...accounts[1], source: 'open_finance' }]);

    expect(await service.create('user-1', input)).toEqual({ connectedAccount: true });
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  it('usa um nome genérico se uma conta não for encontrada na consulta', async () => {
    (prisma.account.findMany as jest.Mock).mockResolvedValue([]);

    await service.create('user-1', input);

    const [outflow, inflow] = (prisma.transaction.create as jest.Mock).mock.calls.map(([args]) => args.data);
    expect(outflow.description).toBe('Transferência para outra conta');
    expect(inflow.description).toBe('Transferência de outra conta');
  });
});

describe('transferSchema', () => {
  it('aceita um pedido válido', () => {
    expect(transferSchema.safeParse(input).success).toBe(true);
  });

  it.each([
    ['contas iguais', { ...input, toAccountId: FROM }],
    ['valor zero', { ...input, amount: 0 }],
    ['valor negativo', { ...input, amount: -5 }],
    ['data em formato inválido', { ...input, date: '10/11/2026' }],
    ['conta que não é UUID', { ...input, fromAccountId: 'abc' }],
  ])('recusa %s', (_label, body) => {
    expect(transferSchema.safeParse(body).success).toBe(false);
  });

  it('a recusa de contas iguais aponta para a conta de destino, com mensagem clara', () => {
    const result = transferSchema.safeParse({ ...input, toAccountId: FROM });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]).toMatchObject({ path: ['toAccountId'], message: 'Escolha duas contas diferentes.' });
    }
  });
});
