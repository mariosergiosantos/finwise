jest.mock('../../lib/prisma', () => {
  const client: any = {
    account: { findFirst: jest.fn() },
    creditCardBill: { findMany: jest.fn() },
    transaction: { findMany: jest.fn(), createMany: jest.fn(), updateMany: jest.fn() },
    importedFile: { create: jest.fn() },
    $executeRaw: jest.fn(),
  };
  // A transacao interativa usa o mesmo cliente simulado.
  client.$transaction = jest.fn(async (callback: (tx: unknown) => unknown) => callback(client));
  return { prisma: client };
});

const mockCategories = jest.fn();
jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => ({ findAllForCategorization: mockCategories })),
}));

const mockResolveRules = jest.fn();
const mockCategorize = jest.fn();
jest.mock('../categorization/transaction-categorizer', () => ({
  transactionCategorizer: {
    resolveRules: (...args: unknown[]) => mockResolveRules(...args),
    categorize: (...args: unknown[]) => mockCategorize(...args),
  },
}));

const mockConsent = jest.fn();
jest.mock('../../lib/auth-service.client', () => ({ getInternalUserConsent: (...args: unknown[]) => mockConsent(...args) }));

import { prisma } from '../../lib/prisma';
import { buildXlsx, excelSerial, type SheetCell } from '../../test/helpers/xlsx-builder';
import { ReconciliationError, reconciliationService } from './reconciliation.service';
import { StatementReadError } from './statement-reader';

const account = prisma.account.findFirst as jest.Mock;
const bills = prisma.creditCardBill.findMany as jest.Mock;
const stored = prisma.transaction.findMany as jest.Mock;
const createMany = prisma.transaction.createMany as jest.Mock;
const updateMany = prisma.transaction.updateMany as jest.Mock;
const importedFileCreate = prisma.importedFile.create as jest.Mock;

function sheet(rows: SheetCell[][], summary?: { total: number; due: string }): Buffer {
  return buildXlsx([
    ...(summary ? [[null, 'Cartão', null, null, null, null, 'Valor', null, 'Vencimento'], [null, 'Cartão', null, null, null, null, summary.total, null, excelSerial(summary.due)]] : []),
    [null, 'Data', 'Lançamento', 'Parcelamento', 'Valor'],
    ...rows,
  ]);
}

const row = (date: string, description: string, value: number, installment: string | null = null): SheetCell[] => [
  null,
  excelSerial(date),
  description,
  installment,
  value,
];

const storedRow = (over: Record<string, unknown> = {}) => ({
  id: 'tx-1',
  description: 'PADARIA CENTRAL',
  amount: '50.00',
  type: 'expense',
  source: 'open_finance',
  transactionDate: new Date('2026-10-25T00:00:00Z'),
  installmentNumber: null,
  installmentsTotal: null,
  ...over,
});

const input = (file: Buffer, over: Record<string, unknown> = {}) => ({
  userId: 'user-1',
  accountId: 'card-1',
  month: 11,
  year: 2026,
  statementTotalCents: null,
  file: { buffer: file, filename: 'fatura.xlsx' },
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  account.mockResolvedValue({ id: 'card-1', name: 'Cartão Itaú', type: 'credit_card' });
  bills.mockResolvedValue([]);
  stored.mockResolvedValue([]);
  mockCategories.mockResolvedValue([]);
  mockResolveRules.mockResolvedValue(new Map());
  mockCategorize.mockImplementation(async (_user: string, items: unknown[]) => items.map(() => ({ categoryName: 'Outros', confidence: 0, source: null })));
  mockConsent.mockResolvedValue({ aiProcessing: true });
  importedFileCreate.mockResolvedValue({ id: 'import-1' });
  createMany.mockResolvedValue({ count: 0 });
  updateMany.mockResolvedValue({ count: 0 });
});

describe('ReconciliationService.preview', () => {
  it('recusa conta que não é do usuário (consulta escopada por userId) ou que não é cartão', async () => {
    account.mockResolvedValueOnce(null);
    await expect(reconciliationService.preview(input(sheet([row('2026-10-25', 'Padaria', 50)])))).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(account).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'card-1', userId: 'user-1' } }));

    account.mockResolvedValueOnce({ id: 'card-1', name: 'Conta', type: 'checking' });
    await expect(reconciliationService.preview(input(sheet([row('2026-10-25', 'Padaria', 50)])))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('propaga erro de leitura do arquivo', async () => {
    await expect(reconciliationService.preview(input(Buffer.from('lixo'), { file: { buffer: Buffer.from('lixo'), filename: 'x.xlsx' } }))).rejects.toBeInstanceOf(
      StatementReadError,
    );
  });

  it('recusa arquivo de outro mês de vencimento, dizendo qual é', async () => {
    const file = sheet([row('2026-10-25', 'Padaria', 50)], { total: 50, due: '2026-10-03' });

    await expect(reconciliationService.preview(input(file))).rejects.toThrow(
      'O arquivo é da fatura que vence em 03/10/2026, mas você escolheu 11/2026.',
    );
    await expect(reconciliationService.preview(input(file))).rejects.toBeInstanceOf(ReconciliationError);
  });

  it('compara, separa o que falta e o que sobra, e confere a soma com o total do arquivo', async () => {
    stored.mockResolvedValue([
      storedRow(),
      storedRow({ id: 'tx-sobra', description: 'COMPRA QUE O BANCO NAO TEM', amount: '9.99' }),
    ]);
    bills.mockResolvedValue([{ totalAmount: '120.00' }]);
    const file = sheet(
      [row('2026-10-25', 'Padaria Central Sao Paulo Bra', 50), row('2026-10-20', 'Parcela que falta', 70, 'Parcela 2 de 3')],
      { total: 120, due: '2026-11-03' },
    );

    const result = await reconciliationService.preview(input(file));

    expect(result.counts).toEqual({ matched: 1, probable: 0, missing: 1, extra: 1 });
    expect(result.missing[0]).toMatchObject({ description: 'Parcela que falta', amount: 70, installmentNumber: 2, installmentsTotal: 3 });
    expect(result.extra[0]).toMatchObject({ id: 'tx-sobra', amount: 9.99 });
    expect(result.totals).toEqual({ file: 120, purchases: 120, credits: 0, app: 59.99, bank: 120, expected: 120, expectedSource: 'arquivo', difference: 60.01 });
    expect(result.integrity).toEqual({ checked: true, ok: true, message: null });
    expect(result.file).toMatchObject({ dueDate: '2026-11-03', lineCount: 2 });
  });

  it('busca as linhas do app pela regra da visão "por fatura" (vencimento da fatura) e ignora as excluídas dos totais', async () => {
    await reconciliationService.preview(input(sheet([row('2026-10-25', 'Padaria', 50)], { total: 50, due: '2026-11-03' })));

    const where = stored.mock.calls[0][0].where;
    expect(where).toMatchObject({ userId: 'user-1', accountId: 'card-1' });
    expect(where.AND).toEqual([
      {
        OR: [
          { billingMonthLockedAt: null, bill: { dueDate: expect.any(Object) } },
          { billingMonthLockedAt: null, billId: null, billingDate: expect.any(Object) },
          { billingMonthLockedAt: { not: null }, billingMonth: expect.any(Object) },
        ],
      },
    ]);
    expect(where.excludedFromTotals).toBe(false);
  });

  it('o total informado vence o do arquivo, que vence o do banco', async () => {
    bills.mockResolvedValue([{ totalAmount: '999.00' }]);
    const file = sheet([row('2026-10-25', 'Padaria', 50)], { total: 888, due: '2026-11-03' });

    expect((await reconciliationService.preview(input(file, { statementTotalCents: 5000 }))).totals.expectedSource).toBe('informado');
    expect((await reconciliationService.preview(input(file))).totals.expectedSource).toBe('arquivo');
    expect((await reconciliationService.preview(input(sheet([row('2026-10-25', 'Padaria', 50)])))).totals.expectedSource).toBe('banco');
  });

  it('inverte a convenção de sinal quando o total só fecha ao contrário (compras negativas)', async () => {
    const file = sheet([row('2026-10-25', 'Padaria Central', -50), row('2026-10-26', 'Estorno', 20)], { total: 30, due: '2026-11-03' });

    const result = await reconciliationService.preview(input(file));

    expect(result.integrity.ok).toBe(true);
    expect(result.totals.file).toBe(30);
    expect(result.missing.map((line) => line.type).sort()).toEqual(['expense', 'income']);
  });

  it('bloqueia (integridade falha) quando a soma lida não fecha com o total', async () => {
    const result = await reconciliationService.preview(
      input(sheet([row('2026-10-25', 'Padaria', 50)], { total: 500, due: '2026-11-03' })),
    );

    expect(result.integrity.ok).toBe(false);
    expect(result.integrity.message).toContain('Nada será alterado');
  });

  describe('crédito que o banco não desconta do total (cashback)', () => {
    const file = (total: number, sign = 1) =>
      sheet(
        [
          row('2026-10-25', 'Padaria Central', 50 * sign),
          row('2026-10-20', 'Mercado', 70 * sign),
          row('2026-10-31', 'Credito Programa Cashback', -12.8 * sign),
          row('2026-10-03', 'Pagamento Com Saldo', -500 * sign),
        ],
        { total, due: '2026-11-03' },
      );

    it('confirma a leitura quando o total é a soma das compras e mantém o crédito como lançamento', async () => {
      const result = await reconciliationService.preview(input(file(120)));

      expect(result.integrity).toEqual({ checked: true, ok: true, message: null });
      expect(result.totals).toMatchObject({ file: 107.2, purchases: 120, credits: 12.8, expected: 120 });
      expect(result.file.lineCount).toBe(3);
      expect(result.missing).toEqual(
        expect.arrayContaining([expect.objectContaining({ description: 'Credito Programa Cashback', type: 'income', amount: 12.8 })]),
      );
    });

    it('vale também para o arquivo com os sinais invertidos', async () => {
      const result = await reconciliationService.preview(input(file(120, -1)));

      expect(result.integrity.ok).toBe(true);
      expect(result.totals).toMatchObject({ file: 107.2, purchases: 120, credits: 12.8 });
    });

    it('continua bloqueando quando nem as compras nem o líquido fecham', async () => {
      const result = await reconciliationService.preview(input(file(190)));

      expect(result.integrity.ok).toBe(false);
      expect(result.integrity.message).toContain('Nada será alterado');
    });
  });

  it('sem nenhum total para conferir, avisa e não libera a correção', async () => {
    const result = await reconciliationService.preview(input(sheet([row('2026-10-25', 'Padaria', 50)])));

    expect(result.integrity).toMatchObject({ checked: false, ok: false });
    expect(result.totals.expected).toBeNull();
    expect(result.totals.bank).toBeNull();
  });

  it('soma créditos do app como redutor do total da fatura', async () => {
    stored.mockResolvedValue([storedRow({ amount: '100.00' }), storedRow({ id: 'tx-2', type: 'income', amount: '10.00', description: 'ESTORNO' })]);

    const result = await reconciliationService.preview(input(sheet([row('2026-10-25', 'Padaria', 90)], { total: 90, due: '2026-11-03' })));

    expect(result.totals.app).toBe(90);
  });
});


describe('ReconciliationService.apply', () => {
  // Arquivo: Padaria (confere), Samsung 15/21 (falta), com total 150.
  const file = () =>
    sheet(
      [
        row('2026-10-25', 'Padaria Central Sao Paulo Bra', 50),
        row('2025-08-17', 'Samsung No Itau Sao Paulo Bra', 100, 'Parcela 15 de 21'),
      ],
      { total: 150, due: '2026-11-03' },
    );
  const apply = (over: Record<string, unknown> = {}) =>
    reconciliationService.apply({ ...input(file()), addLines: [], excludeIds: [], ...over } as never);

  // A linha do arquivo e a 4 (resumo 2 linhas + cabecalho + 1a compra = 4; Samsung = 5).
  const SAMSUNG_LINE = 5;

  beforeEach(() => {
    stored.mockResolvedValue([
      storedRow(),
      storedRow({ id: 'tx-sobra', description: 'COMPRA SO NO APP', amount: '9.99' }),
      storedRow({ id: 'tx-parcela', description: 'OUTRA PARCELA', amount: '30.00', installmentNumber: 2, installmentsTotal: 3, transactionDate: new Date('2026-10-24T00:00:00Z') }),
      storedRow({ id: 'tx-parcela2', description: 'MAIS UMA PARCELA', amount: '31.00', installmentNumber: 1, installmentsTotal: 3, transactionDate: new Date('2026-10-24T00:00:00Z') }),
    ]);
    bills.mockResolvedValue([{ id: 'bill-nov', totalAmount: '150.00' }]);
  });

  it('exige ao menos uma correção escolhida', async () => {
    await expect(apply()).rejects.toMatchObject({ statusCode: 400 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('insere a linha que falta (fatura vinculada, parcela na data das outras parcelas) e registra o import', async () => {
    mockCategorize.mockResolvedValue([{ categoryId: 'cat-1', subCategoryId: 'sub-1', categoryName: 'X', confidence: 1, source: 'rule' }]);

    const result = await apply({ addLines: [SAMSUNG_LINE] });

    expect(result).toMatchObject({ added: 1, excluded: 0, importedFileId: 'import-1', skipped: { lines: [], ids: [] } });
    expect(importedFileCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1', fileName: 'fatura.xlsx', status: 'completed', transactionsCount: 1, bank: 'Cartão Itaú',
        totalAmount: 100, referenceMonth: 11, referenceYear: 2026,
      }),
    });
    const data = createMany.mock.calls[0][0].data;
    expect(data).toEqual([
      expect.objectContaining({
        userId: 'user-1', accountId: 'card-1', description: 'Samsung No Itau Sao Paulo Bra', amount: 100, type: 'expense',
        source: 'statement', status: 'confirmed', billId: 'bill-nov', importedFileId: 'import-1',
        installmentNumber: 15, installmentsTotal: 21, merchantKey: 'samsung no itau sao paulo bra',
        categoryId: 'cat-1', subCategoryId: 'sub-1', categorySource: 'rule',
      }),
    ]);
    // Data da parcela = a das outras parcelas da fatura (24/10), nao a da compra original (17/08/2025).
    expect(data[0].transactionDate).toEqual(new Date('2026-10-24T00:00:00Z'));
    expect(data[0].purchaseDate).toEqual(new Date('2025-08-17T00:00:00Z'));
    expect(data[0].billingDate).toEqual(new Date(Date.UTC(2026, 10, 1)));
  });

  it('sem outras parcelas na fatura, a data cai no dia 24 do mês anterior ao vencimento (e vira o ano em janeiro)', async () => {
    stored.mockResolvedValue([storedRow()]);

    await apply({ addLines: [SAMSUNG_LINE] });
    expect(createMany.mock.calls[0][0].data[0].transactionDate).toEqual(new Date(Date.UTC(2026, 9, 24)));

    createMany.mockClear();
    const january = sheet([row('2025-08-17', 'Samsung No Itau', 100, 'Parcela 15 de 21')], { total: 100, due: '2027-01-03' });
    await reconciliationService.apply({ ...input(january, { month: 1, year: 2027 }), addLines: [4], excludeIds: [] } as never);
    expect(createMany.mock.calls[0][0].data[0].transactionDate).toEqual(new Date(Date.UTC(2026, 11, 24)));
  });

  it('compra sem parcela mantém a data do arquivo e sem regra fica sem categoria', async () => {
    stored.mockResolvedValue([]);
    const single = sheet([row('2026-10-25', 'Loja Nova', 50)], { total: 50, due: '2026-11-03' });

    await reconciliationService.apply({ ...input(single), addLines: [4], excludeIds: [] } as never);

    const created = createMany.mock.calls[0][0].data[0];
    expect(created.transactionDate).toEqual(new Date('2026-10-25T00:00:00Z'));
    expect(created).not.toHaveProperty('categoryId');
  });

  it('exclui dos totais só o que de fato sobra e ignora (skipped) o que não é divergência', async () => {
    const result = await apply({ excludeIds: ['tx-sobra', 'tx-1', 'id-que-nao-existe'], addLines: [4, 99] });

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['tx-sobra'] }, userId: 'user-1', accountId: 'card-1' },
      data: { excludedFromTotals: true, exclusionReason: 'manual' },
    });
    expect(result).toMatchObject({ added: 0, excluded: 1, importedFileId: null, skipped: { lines: [4, 99], ids: ['tx-1', 'id-que-nao-existe'] } });
    expect(importedFileCreate).not.toHaveBeenCalled();
    expect(createMany).not.toHaveBeenCalled();
  });

  it('"provável": insere a linha do banco e exclui a do app quando o usuário diz que são compras diferentes', async () => {
    stored.mockResolvedValue([storedRow({ id: 'tx-posto', description: 'POSTO NOSSA SENHORA', amount: '50.00' })]);
    const probable = sheet([row('2026-10-25', 'Mercado Bom Preco', 50)], { total: 50, due: '2026-11-03' });

    const result = await reconciliationService.apply({ ...input(probable), addLines: [4], excludeIds: ['tx-posto'] } as never);

    expect(result).toMatchObject({ added: 1, excluded: 1 });
  });

  it('bloqueia sem gravar nada quando a leitura não fecha com o total', async () => {
    const bad = sheet([row('2026-10-25', 'Padaria', 50)], { total: 500, due: '2026-11-03' });

    await expect(reconciliationService.apply({ ...input(bad), addLines: [4], excludeIds: [] } as never)).rejects.toMatchObject({ statusCode: 422 });
    expect(createMany).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  describe('categorização das linhas inseridas', () => {
    const aiResult = { categoryId: 'cat-ai', subCategoryId: 'sub-ai', categoryName: 'Eletrônicos', confidence: 0.82, source: 'ai' as const };

    it('usa regras e IA (só nas linhas que serão inseridas) e grava a origem e a confiança', async () => {
      mockCategorize.mockResolvedValue([aiResult]);

      await apply({ addLines: [SAMSUNG_LINE, 99] });

      expect(mockCategorize).toHaveBeenCalledWith(
        'user-1',
        [{ description: 'Samsung No Itau Sao Paulo Bra', amount: 10000, type: 'expense', date: '2025-08-17' }],
        [],
      );
      expect(createMany.mock.calls[0][0].data[0]).toMatchObject({
        categoryId: 'cat-ai', subCategoryId: 'sub-ai', categorySource: 'ai', categoryConfidence: 0.82,
      });
    });

    it('categoriza ANTES de abrir a transação do banco (a IA é externa e pode demorar)', async () => {
      const order: string[] = [];
      mockCategorize.mockImplementation(async () => {
        order.push('categorize');
        return [aiResult];
      });
      (prisma.$transaction as jest.Mock).mockImplementationOnce(async (callback: (tx: unknown) => unknown) => {
        order.push('transaction');
        return callback(prisma);
      });

      await apply({ addLines: [SAMSUNG_LINE] });

      expect(order).toEqual(['categorize', 'transaction']);
    });

    it('com a IA recusada nas configurações de privacidade, só usa as regras e não chama a IA', async () => {
      mockConsent.mockResolvedValue({ aiProcessing: false });
      mockResolveRules.mockResolvedValue(new Map([[0, { categoryId: 'cat-rule', categoryName: 'X', confidence: 1, source: 'rule' }]]));

      await apply({ addLines: [SAMSUNG_LINE] });

      expect(mockCategorize).not.toHaveBeenCalled();
      expect(createMany.mock.calls[0][0].data[0]).toMatchObject({ categoryId: 'cat-rule', categorySource: 'rule', subCategoryId: null });
    });

    it('sem registro de consentimento vale o padrão do app (IA permitida); falha na consulta, não', async () => {
      mockConsent.mockResolvedValueOnce(null);
      mockCategorize.mockResolvedValue([aiResult]);
      await apply({ addLines: [SAMSUNG_LINE] });
      expect(mockCategorize).toHaveBeenCalledTimes(1);

      mockCategorize.mockClear();
      mockConsent.mockRejectedValueOnce(new Error('auth fora do ar'));
      await apply({ addLines: [SAMSUNG_LINE] });
      expect(mockCategorize).not.toHaveBeenCalled();
    });

    it('IA sem decisão (fallback, sem ids) ou sem origem deixa a linha sem categoria, e a correção segue', async () => {
      mockCategorize.mockResolvedValue([{ categoryName: 'Outros', confidence: 0, source: 'ai' }]);

      const result = await apply({ addLines: [SAMSUNG_LINE] });

      expect(result.added).toBe(1);
      expect(createMany.mock.calls[0][0].data[0]).not.toHaveProperty('categoryId');
    });

    it('só exclusões ou leitura que não fecha não consultam categorias nem IA', async () => {
      await apply({ excludeIds: ['tx-sobra'] });
      expect(mockCategorize).not.toHaveBeenCalled();
      expect(mockCategories).not.toHaveBeenCalled();

      const bad = sheet([row('2026-10-25', 'Padaria', 50)], { total: 500, due: '2026-11-03' });
      await expect(reconciliationService.apply({ ...input(bad), addLines: [4], excludeIds: [] } as never)).rejects.toMatchObject({ statusCode: 422 });
      expect(mockCategorize).not.toHaveBeenCalled();
    });
  });

  it('trava a fatura com lock de banco e devolve a análise de depois das correções', async () => {
    const result = await apply({ addLines: [SAMSUNG_LINE] });

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(result.preview.counts).toBeDefined();
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 30_000 });
  });
});

describe('ReconciliationService.apply — mês da fatura', () => {
  const january = () => sheet([row('2025-08-17', 'Samsung No Itau', 100, 'Parcela 15 de 21'), row('2026-12-20', 'Loja Nova', 50)], { total: 150, due: '2027-01-03' });
  const applyJanuary = () =>
    reconciliationService.apply({ ...input(january(), { month: 1, year: 2027 }), addLines: [4, 5], excludeIds: [] } as never);
  const card = (cycle: Record<string, unknown>) =>
    account.mockResolvedValue({ id: 'card-1', name: 'Cartão Itaú', type: 'credit_card', ...cycle });

  it.each([
    ['vencimento no mês seguinte ao fechamento', { closingDay: 26, dueDay: 3 }, '2027-01-01'],
    ['vencimento no mês do fechamento', { closingDay: 1, dueDay: 10 }, '2027-01-01'],
    ['ciclo só das datas do banco', { closeDate: new Date('2026-12-26'), dueDate: new Date('2027-01-03') }, '2027-01-01'],
  ])('grava o mês do vencimento da fatura (%s)', async (_name, cycle, expected) => {
    card(cycle);

    await applyJanuary();

    const data = createMany.mock.calls[0][0].data;
    expect(data.map((line: any) => line.billingMonth.toISOString().slice(0, 10))).toEqual([expected, expected]);
  });

  it('cartão sem ciclo: billingMonth nulo', async () => {
    card({ closingDay: null, dueDay: null });

    await applyJanuary();

    expect(createMany.mock.calls[0][0].data.map((line: any) => line.billingMonth)).toEqual([null, null]);
  });
});
