const mockTx = {
  $executeRaw: jest.fn(),
  investment: { findFirst: jest.fn(), update: jest.fn() },
  investmentMovement: { create: jest.fn(), findFirst: jest.fn(), delete: jest.fn() },
  account: { findFirst: jest.fn() },
  transaction: { create: jest.fn(), deleteMany: jest.fn() },
  category: { findFirst: jest.fn() },
};

jest.mock('../../lib/prisma', () => ({
  prisma: {
    $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(mockTx)),
    investment: { findFirst: jest.fn() },
    investmentMovement: { findMany: jest.fn() },
  },
}));

import { prisma } from '../../lib/prisma';
import { computeMovementEffect, InvestmentMovementService } from './investment-movement.service';

const prismaMock = prisma as any;
const service = new InvestmentMovementService();

const USER = 'user-1';
const INV = '11111111-1111-4111-8111-111111111111';
const ACC = '22222222-2222-4222-8222-222222222222';

const position = (overrides: Record<string, unknown> = {}) => ({
  id: INV,
  userId: USER,
  name: 'CDB Banco X',
  amount: '1000',
  currentValue: '1500',
  status: 'active',
  source: 'manual',
  ...overrides,
});

const movementRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'mov-1',
  userId: USER,
  investmentId: INV,
  kind: 'contribution',
  amount: '100',
  costDelta: '100',
  valueDelta: '100',
  occurredAt: new Date('2026-11-10'),
  note: null,
  createdAt: new Date('2026-11-10T12:00:00Z'),
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockTx.$executeRaw.mockResolvedValue(1);
  mockTx.investment.update.mockResolvedValue(position());
  mockTx.investmentMovement.create.mockImplementation(({ data }: any) => Promise.resolve({ ...movementRow(), ...data }));
  mockTx.account.findFirst.mockResolvedValue({ id: ACC, type: 'checking', source: 'manual' });
  mockTx.category.findFirst.mockImplementation(({ where }: any) =>
    Promise.resolve({ id: `sub:${where.name}`, parentId: `cat:${where.parent.name}` }),
  );
});

describe('computeMovementEffect', () => {
  it('aporte soma no aplicado e no valor atual', () => {
    expect(computeMovementEffect('contribution', 10000, 100000, 150000)).toEqual({ costDelta: 10000, valueDelta: 10000 });
  });

  it('resgate parcial tira o aplicado na mesma proporcao do valor atual', () => {
    // 300 de 1500 = 20% do valor; 20% de 1000 aplicados = 200.
    expect(computeMovementEffect('withdrawal', 30000, 100000, 150000)).toEqual({ costDelta: -20000, valueDelta: -30000 });
  });

  it('resgate total zera o aplicado e o valor', () => {
    expect(computeMovementEffect('withdrawal', 150000, 100000, 150000)).toEqual({ costDelta: -100000, valueDelta: -150000 });
  });

  it('rendimento e perda mexem so no valor atual', () => {
    expect(computeMovementEffect('yield', 5000, 100000, 150000)).toEqual({ costDelta: 0, valueDelta: 5000 });
    expect(computeMovementEffect('loss', 5000, 100000, 150000)).toEqual({ costDelta: 0, valueDelta: -5000 });
  });

  it('resgate ou perda acima do valor atual nao existem', () => {
    expect(computeMovementEffect('withdrawal', 150001, 100000, 150000)).toBeNull();
    expect(computeMovementEffect('loss', 150001, 100000, 150000)).toBeNull();
    expect(computeMovementEffect('withdrawal', 100, 0, 0)).toBeNull();
  });
});

describe('InvestmentMovementService.addMovement', () => {
  it('aporte sem conta: atualiza a posicao, grava o movimento e nao cria transacao', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());

    const result = await service.addMovement(USER, INV, { kind: 'contribution', amount: 200, note: 'Salario' });

    expect(mockTx.investment.findFirst).toHaveBeenCalledWith({ where: { id: INV, userId: USER } });
    expect(mockTx.investment.update).toHaveBeenCalledWith({ where: { id: INV }, data: { amount: 1200, currentValue: 1700 } });
    expect(mockTx.investmentMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: USER,
        investmentId: INV,
        kind: 'contribution',
        amount: 200,
        costDelta: 200,
        valueDelta: 200,
        note: 'Salario',
      }),
    });
    expect(mockTx.transaction.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ movement: { kind: 'contribution', amount: 200 } });
  });

  it('aporte com conta de origem cria uma ponta de saida que conta nos totais, em Investimentos', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());

    await service.addMovement(USER, INV, { kind: 'contribution', amount: 200, accountId: ACC, occurredAt: new Date('2026-11-05') });

    const movementId = mockTx.investmentMovement.create.mock.calls[0][0].data.id;
    expect(mockTx.transaction.create).toHaveBeenCalledTimes(1);
    expect(mockTx.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: USER,
        accountId: ACC,
        type: 'expense',
        amount: 200,
        description: 'Aporte em CDB Banco X',
        excludedFromTotals: false,
        exclusionReason: 'investment',
        categoryId: 'cat:Financeiro',
        subCategoryId: 'sub:Investimentos',
        investmentMovementId: movementId,
        transactionDate: new Date('2026-11-05'),
      }),
    });
    expect(mockTx.transaction.create.mock.calls[0][0].data.transferGroupId).toEqual(expect.any(String));
  });

  it('WEA-03: aporte pode sair do caixa de uma conta de investimentos manual (ponta fora dos totais, ligada ao movimento)', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());
    mockTx.account.findFirst.mockResolvedValue({ id: ACC, type: 'investment', source: 'manual' });

    const result = await service.addMovement(USER, INV, { kind: 'contribution', amount: 1000, accountId: ACC });

    const movementId = mockTx.investmentMovement.create.mock.calls[0][0].data.id;
    expect(result).toMatchObject({ movement: { kind: 'contribution', amount: 1000 } });
    expect(mockTx.transaction.create).toHaveBeenCalledTimes(1);
    expect(mockTx.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        accountId: ACC,
        type: 'expense',
        amount: 1000,
        excludedFromTotals: true,
        exclusionReason: 'investment',
        investmentMovementId: movementId,
      }),
    });
  });

  it('WEA-03: nao trava quando o caixa da conta de investimentos e menor que o aporte (igual as contas comuns)', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());
    mockTx.account.findFirst.mockResolvedValue({ id: ACC, type: 'investment', source: 'manual' });

    const result = await service.addMovement(USER, INV, { kind: 'contribution', amount: 5000, accountId: ACC });

    expect(result).toMatchObject({ movement: { amount: 5000 } });
    expect(mockTx.transaction.create).toHaveBeenCalledTimes(1);
  });

  it('WEA-03: resgate pode voltar para o caixa de uma conta de investimentos manual', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());
    mockTx.account.findFirst.mockResolvedValue({ id: ACC, type: 'investment', source: 'manual' });

    await service.addMovement(USER, INV, { kind: 'withdrawal', amount: 300, accountId: ACC });

    expect(mockTx.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ accountId: ACC, type: 'income', amount: 300, exclusionReason: 'investment' }),
    });
  });

  it('WEA-03: conta de investimentos conectada ao banco continua recusada', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());
    mockTx.account.findFirst.mockResolvedValue({ id: ACC, type: 'investment', source: 'open_finance' });

    expect(await service.addMovement(USER, INV, { kind: 'contribution', amount: 1, accountId: ACC })).toEqual({ connectedAccount: true });
    expect(mockTx.transaction.create).not.toHaveBeenCalled();
  });

  it('resgate com conta de destino cria uma ponta de entrada e reduz a posicao', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());

    await service.addMovement(USER, INV, { kind: 'withdrawal', amount: 300, accountId: ACC });

    expect(mockTx.investment.update).toHaveBeenCalledWith({ where: { id: INV }, data: { amount: 800, currentValue: 1200 } });
    expect(mockTx.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'income', amount: 300, description: 'Resgate de CDB Banco X', exclusionReason: 'investment' }),
    });
  });

  it('resgate total marca a posicao como resgatada', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());

    await service.addMovement(USER, INV, { kind: 'withdrawal', amount: 1500 });

    expect(mockTx.investment.update).toHaveBeenCalledWith({
      where: { id: INV },
      data: { amount: 0, currentValue: 0, status: 'redeemed' },
    });
  });

  it('rendimento sobe so o valor atual e nao cria transacao', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());

    await service.addMovement(USER, INV, { kind: 'yield', amount: 45.5 });

    expect(mockTx.investment.update).toHaveBeenCalledWith({ where: { id: INV }, data: { amount: 1000, currentValue: 1545.5 } });
    expect(mockTx.transaction.create).not.toHaveBeenCalled();
  });

  it('sem valor atual, parte do aplicado', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position({ currentValue: null }));

    await service.addMovement(USER, INV, { kind: 'yield', amount: 10 });

    expect(mockTx.investment.update).toHaveBeenCalledWith({ where: { id: INV }, data: { amount: 1000, currentValue: 1010 } });
  });

  it('devolve notFound para posicao inexistente ou de outro usuario', async () => {
    mockTx.investment.findFirst.mockResolvedValue(null);
    expect(await service.addMovement(USER, INV, { kind: 'yield', amount: 1 })).toEqual({ notFound: true });
    expect(mockTx.investmentMovement.create).not.toHaveBeenCalled();
  });

  it('posicao conectada ao banco e somente leitura', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position({ source: 'open_finance' }));
    expect(await service.addMovement(USER, INV, { kind: 'yield', amount: 1 })).toEqual({ readOnly: true });
    expect(mockTx.investment.update).not.toHaveBeenCalled();
  });

  it('posicao resgatada ou vencida nao recebe movimento', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position({ status: 'redeemed' }));
    expect(await service.addMovement(USER, INV, { kind: 'contribution', amount: 1 })).toEqual({ notActive: true });
  });

  it('recusa resgate maior que o valor atual', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());
    expect(await service.addMovement(USER, INV, { kind: 'withdrawal', amount: 1500.01 })).toEqual({ insufficient: true });
    expect(mockTx.investment.update).not.toHaveBeenCalled();
  });

  it('recusa conta que nao e do usuario ou de cartao', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());

    mockTx.account.findFirst.mockResolvedValueOnce(null);
    expect(await service.addMovement(USER, INV, { kind: 'contribution', amount: 1, accountId: ACC })).toEqual({ invalidAccount: true });
    expect(mockTx.account.findFirst).toHaveBeenCalledWith({ where: { id: ACC, userId: USER }, select: { id: true, type: true, source: true, archivedAt: true } });

    mockTx.account.findFirst.mockResolvedValueOnce({ id: ACC, type: 'credit_card', source: 'manual' });
    expect(await service.addMovement(USER, INV, { kind: 'contribution', amount: 1, accountId: ACC })).toEqual({ invalidAccount: true });
    expect(mockTx.investmentMovement.create).not.toHaveBeenCalled();
  });

  it.each(['contribution', 'withdrawal'] as const)('recusa conta arquivada no %s: o resumo ignora a conta e o patrimonio subiria sem a ponta', async (kind) => {
    mockTx.investment.findFirst.mockResolvedValue(position());
    mockTx.account.findFirst.mockResolvedValue({ id: ACC, type: 'investment', source: 'manual', archivedAt: new Date('2026-10-01') });

    expect(await service.addMovement(USER, INV, { kind, amount: 1, accountId: ACC })).toEqual({ invalidAccount: true });
    expect(mockTx.investmentMovement.create).not.toHaveBeenCalled();
    expect(mockTx.transaction.create).not.toHaveBeenCalled();
  });

  it('recusa conta conectada ao banco: o lancamento manual duplicaria na sincronizacao', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());
    mockTx.account.findFirst.mockResolvedValue({ id: ACC, type: 'checking', source: 'open_finance' });

    expect(await service.addMovement(USER, INV, { kind: 'contribution', amount: 1, accountId: ACC })).toEqual({ connectedAccount: true });
    expect(mockTx.investmentMovement.create).not.toHaveBeenCalled();
  });
});

describe('serializacao por posicao (WEA-01)', () => {
  const lockText = () => (mockTx.$executeRaw.mock.calls[0][0] as string[]).join('?');

  it('addMovement trava a posicao (advisory lock da transacao) antes de ler os valores', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());

    await service.addMovement(USER, INV, { kind: 'contribution', amount: 100 });

    expect(mockTx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(lockText()).toContain('pg_advisory_xact_lock');
    expect(mockTx.$executeRaw.mock.calls[0][1]).toBe(`investment:${INV}`);
    expect(mockTx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(mockTx.investment.findFirst.mock.invocationCallOrder[0]);
  });

  it('deleteMovement trava a posicao do movimento e relê o movimento depois do lock', async () => {
    mockTx.investmentMovement.findFirst.mockResolvedValue(movementRow());
    mockTx.investment.findFirst.mockResolvedValue(position({ amount: '1200', currentValue: '1700' }));

    await service.deleteMovement(USER, 'mov-1');

    expect(mockTx.$executeRaw.mock.calls[0][1]).toBe(`investment:${INV}`);
    expect(mockTx.investmentMovement.findFirst).toHaveBeenCalledTimes(2);
    const [firstRead, secondRead] = mockTx.investmentMovement.findFirst.mock.invocationCallOrder;
    const lock = mockTx.$executeRaw.mock.invocationCallOrder[0];
    expect(firstRead).toBeLessThan(lock);
    expect(lock).toBeLessThan(secondRead);
    expect(lock).toBeLessThan(mockTx.investment.findFirst.mock.invocationCallOrder[0]);
  });

  it('deleteMovement de movimento que sumiu durante a espera do lock devolve notFound, sem apagar nada', async () => {
    mockTx.investmentMovement.findFirst.mockResolvedValueOnce(movementRow()).mockResolvedValueOnce(null);

    expect(await service.deleteMovement(USER, 'mov-1')).toEqual({ notFound: true });
    expect(mockTx.investmentMovement.delete).not.toHaveBeenCalled();
    expect(mockTx.investment.update).not.toHaveBeenCalled();
  });
});

describe('InvestmentMovementService.deleteMovement', () => {
  it('desfaz o efeito na posicao e apaga as pontas antes do movimento', async () => {
    mockTx.investmentMovement.findFirst.mockResolvedValue(movementRow());
    mockTx.investment.findFirst.mockResolvedValue(position({ amount: '1200', currentValue: '1700' }));

    const result = await service.deleteMovement(USER, 'mov-1', INV);

    expect(result).toEqual({ ok: true });
    expect(mockTx.investmentMovement.findFirst).toHaveBeenCalledWith({ where: { id: 'mov-1', userId: USER, investmentId: INV } });
    expect(mockTx.transaction.deleteMany).toHaveBeenCalledWith({ where: { userId: USER, investmentMovementId: 'mov-1' } });
    expect(mockTx.investment.update).toHaveBeenCalledWith({ where: { id: INV }, data: { amount: 1100, currentValue: 1600 } });
    expect(mockTx.transaction.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      mockTx.investmentMovement.delete.mock.invocationCallOrder[0],
    );
  });

  it('sem investmentId (exclusao pela ponta), busca so pelo usuario', async () => {
    mockTx.investmentMovement.findFirst.mockResolvedValue(movementRow());
    mockTx.investment.findFirst.mockResolvedValue(position({ amount: '1200', currentValue: '1700' }));

    await service.deleteMovement(USER, 'mov-1');

    expect(mockTx.investmentMovement.findFirst).toHaveBeenCalledWith({ where: { id: 'mov-1', userId: USER } });
  });

  it('excluir um resgate devolve o aplicado e reabre a posicao resgatada', async () => {
    mockTx.investmentMovement.findFirst.mockResolvedValue(
      movementRow({ kind: 'withdrawal', amount: '1500', costDelta: '-1000', valueDelta: '-1500' }),
    );
    mockTx.investment.findFirst.mockResolvedValue(position({ amount: '0', currentValue: '0', status: 'redeemed' }));

    await service.deleteMovement(USER, 'mov-1');

    expect(mockTx.investment.update).toHaveBeenCalledWith({
      where: { id: INV },
      data: { amount: 1000, currentValue: 1500, status: 'active' },
    });
  });

  it('recusa quando desfazer deixaria a posicao negativa (ha movimentos posteriores)', async () => {
    mockTx.investmentMovement.findFirst.mockResolvedValue(movementRow({ amount: '1000', costDelta: '1000', valueDelta: '1000' }));
    mockTx.investment.findFirst.mockResolvedValue(position({ amount: '400', currentValue: '400' }));

    expect(await service.deleteMovement(USER, 'mov-1')).toEqual({ conflict: true });
    expect(mockTx.transaction.deleteMany).not.toHaveBeenCalled();
    expect(mockTx.investmentMovement.delete).not.toHaveBeenCalled();
  });

  it('devolve notFound sem movimento ou sem posicao do usuario', async () => {
    mockTx.investmentMovement.findFirst.mockResolvedValueOnce(null);
    expect(await service.deleteMovement(USER, 'mov-1')).toEqual({ notFound: true });

    mockTx.investmentMovement.findFirst.mockResolvedValue(movementRow());
    mockTx.investment.findFirst.mockResolvedValueOnce(null);
    expect(await service.deleteMovement(USER, 'mov-1')).toEqual({ notFound: true });
  });
});

describe('InvestmentMovementService.listMovements', () => {
  it('lista os movimentos da posicao do usuario, mais recentes primeiro', async () => {
    prismaMock.investment.findFirst.mockResolvedValue({ id: INV });
    prismaMock.investmentMovement.findMany.mockResolvedValue([movementRow({ amount: '100.5' })]);

    const result = await service.listMovements(USER, INV);

    expect(prismaMock.investment.findFirst).toHaveBeenCalledWith({ where: { id: INV, userId: USER }, select: { id: true } });
    expect(prismaMock.investmentMovement.findMany).toHaveBeenCalledWith({
      where: { investmentId: INV, userId: USER },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
    });
    expect(result).toEqual({ data: [expect.objectContaining({ id: 'mov-1', kind: 'contribution', amount: 100.5, costDelta: 100, valueDelta: 100 })] });
  });

  it('devolve notFound quando a posicao nao e do usuario', async () => {
    prismaMock.investment.findFirst.mockResolvedValue(null);
    expect(await service.listMovements(USER, INV)).toEqual({ notFound: true });
  });
});

describe('InvestmentMovementService: ponta nos totais', () => {
  it('resgate numa conta comum conta como receita em Resgate de investimento', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());

    await service.addMovement(USER, INV, { kind: 'withdrawal', amount: 300, accountId: ACC });

    expect(mockTx.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'income', excludedFromTotals: false, subCategoryId: 'sub:Resgate de investimento' }),
    });
  });

  it('caixa da corretora: a transferencia ja contou, entao a ponta fica fora dos totais e sem categoria', async () => {
    mockTx.investment.findFirst.mockResolvedValue(position());
    mockTx.account.findFirst.mockResolvedValue({ id: ACC, type: 'investment', source: 'manual' });

    await service.addMovement(USER, INV, { kind: 'contribution', amount: 200, accountId: ACC });

    const data = mockTx.transaction.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ excludedFromTotals: true, exclusionReason: 'investment' });
    expect(data).not.toHaveProperty('categoryId');
  });
});
