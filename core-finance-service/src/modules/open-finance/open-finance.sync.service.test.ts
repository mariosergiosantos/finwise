jest.mock('../../lib/prisma', () => ({
  prisma: {
    openFinanceConnection: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    openFinanceTombstone: {
      findMany: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    openFinanceWebhookEvent: { deleteMany: jest.fn() },
    institution: { upsert: jest.fn() },
    account: { upsert: jest.fn(), findUnique: jest.fn(), findMany: jest.fn() },
    creditCardBill: { upsert: jest.fn(), findMany: jest.fn() },
    transaction: {
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}));

jest.mock('../refunds/refund.service', () => ({ refundService: { detectForUser: jest.fn() } }));
jest.mock('../transfer-detection/transfer-detection.service', () => ({
  transferDetectionService: { detectForUser: jest.fn(), unflagPair: jest.fn(), releasePartners: jest.fn() },
}));

import { prisma } from '../../lib/prisma';
import { refundService } from '../refunds/refund.service';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { AUTO_DETECTION_WINDOW_DAYS } from '../transfer-detection/transfer-detection.constants';
import type { PluggyItem, PluggyTransaction } from '../../lib/pluggy.client';
import { mapTransaction } from './open-finance.mappers';
import { OpenFinanceSyncService, SyncPendingError } from './open-finance.sync.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const detectRefunds = refundService.detectForUser as jest.Mock;
const detectForUser = transferDetectionService.detectForUser as jest.Mock;
const unflagPair = transferDetectionService.unflagPair as jest.Mock;
const releasePartners = transferDetectionService.releasePartners as jest.Mock;

const categories = [
  { id: 'alimentacao', name: 'Alimentação', parent_id: null },
  { id: 'supermercado', name: 'Supermercado', parent_id: 'alimentacao' },
];

const item: PluggyItem = {
  id: 'item-1',
  status: 'UPDATED',
  executionStatus: 'SUCCESS',
  clientUserId: USER_ID,
  connector: { id: 612, name: 'Nubank', primaryColor: '820AD1' },
  consentExpiresAt: null,
};

const pluggyTx = (overrides: Partial<PluggyTransaction> = {}): PluggyTransaction => ({
  id: 'tx-1',
  accountId: 'p-acc',
  description: 'Supermercado',
  amount: 75,
  date: '2026-10-10T00:00:00.000Z',
  type: 'DEBIT',
  status: 'POSTED',
  categoryId: '10000000',
  providerId: 'prov-1',
  ...overrides,
});

const connection = {
  id: 'conn-1',
  userId: USER_ID,
  itemId: 'item-1',
  status: 'active',
  lastSyncedAt: new Date('2026-11-01T00:00:00.000Z'),
};

function buildService(overrides: Record<string, unknown> = {}) {
  const deps = {
    pluggy: {
      getItem: jest.fn().mockResolvedValue(item),
      listAccounts: jest.fn().mockResolvedValue([]),
      listBills: jest.fn().mockResolvedValue([]),
      listTransactions: jest.fn().mockResolvedValue([]),
      listTransactionsByIds: jest.fn().mockResolvedValue([]),
      listInvestments: jest.fn().mockResolvedValue([]),
      listLoans: jest.fn().mockResolvedValue([]),
      disableAutoSync: jest.fn().mockResolvedValue(undefined),
      deleteItem: jest.fn().mockResolvedValue(undefined),
    },
    consent: jest.fn().mockResolvedValue({ openFinance: true }),
    positions: { syncPositions: jest.fn().mockResolvedValue(undefined) },
    gate: {
      getFeatureLimit: jest.fn().mockResolvedValue(3),
      hasFeatureAccess: jest.fn().mockResolvedValue(true),
      getSubscriptionInfo: jest.fn().mockResolvedValue({
        status: 'ACTIVE',
        features: [{ featureKey: 'open_finance_connections', limit: 3 }],
      }),
    },
    categories: {
      findAll: jest.fn().mockResolvedValue(categories),
      findAllForCategorization: jest.fn().mockResolvedValue(categories),
    },
    categorizer: {
      resolveRules: jest.fn().mockResolvedValue(new Map()),
      categorize: jest.fn().mockResolvedValue([]),
    },
    budgetAlerts: { checkInserted: jest.fn().mockResolvedValue(undefined) },
    notify: jest.fn().mockResolvedValue(undefined),
    now: () => new Date('2026-11-06T12:00:00.000Z'),
    ...overrides,
  };
  return { service: new OpenFinanceSyncService(deps as never), deps };
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  db.transaction.findMany.mockResolvedValue([]);
  db.account.findMany.mockResolvedValue([]);
  db.creditCardBill.findMany.mockResolvedValue([]);
  db.transaction.create.mockImplementation(async ({ data }) => ({ id: `local-${data.externalId}`, ...data }));
  db.openFinanceTombstone.findMany.mockResolvedValue([]);
  db.openFinanceConnection.findUnique.mockResolvedValue(connection);
  db.openFinanceConnection.count.mockResolvedValue(0);
  db.institution.upsert.mockResolvedValue({ id: 'inst-1' });
  db.account.upsert.mockResolvedValue({ id: 'acc-1', type: 'checking' });
  db.account.findUnique.mockResolvedValue({ id: 'acc-1', userId: USER_ID });
  db.openFinanceConnection.update.mockResolvedValue(connection);
  detectForUser.mockResolvedValue({});
  unflagPair.mockResolvedValue(undefined);
  releasePartners.mockResolvedValue(undefined);
});

describe('upsertTransactions', () => {
  const account = { id: 'acc-1', userId: USER_ID };

  it('cria transacao nova com origem e categoria mapeada', async () => {
    const { service } = buildService();

    await service.upsertTransactions(account, [pluggyTx()], { firstSync: true });

    expect(db.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: USER_ID,
        accountId: 'acc-1',
        source: 'open_finance',
        externalId: 'tx-1',
        categoryId: 'alimentacao',
        subCategoryId: 'supermercado',
        categorySource: 'provider',
        merchantKey: expect.any(String),
      }),
    });
  });

  it('regra do usuario vence a categoria do banco', async () => {
    const { service, deps } = buildService();
    deps.categorizer.resolveRules.mockResolvedValue(new Map([
      [0, { categoryId: 'regra-cat', subCategoryId: 'regra-sub', categoryName: 'R', confidence: 1, source: 'rule' }],
    ]));

    await service.upsertTransactions(account, [pluggyTx()], { firstSync: true });

    expect(db.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        categoryId: 'regra-cat', subCategoryId: 'regra-sub', categorySource: 'rule', categoryConfidence: 1,
      }),
    });
    expect(deps.categorizer.categorize).not.toHaveBeenCalled();
  });

  it('regra tambem preenche linha existente ainda sem categoria', async () => {
    const { service, deps } = buildService();
    deps.categorizer.resolveRules.mockResolvedValue(new Map([
      [0, { categoryId: 'regra-cat', subCategoryId: null, categoryName: 'R', confidence: 1, source: 'rule' }],
    ]));
    db.transaction.findMany.mockResolvedValue([{ id: 'local-1', externalId: 'tx-1', categoryId: null, categoryLockedAt: null }]);

    await service.upsertTransactions(account, [pluggyTx()], { firstSync: false });

    expect(db.transaction.update.mock.calls[0][0].data).toMatchObject({ categoryId: 'regra-cat', categorySource: 'rule' });
  });

  it('envia o valor em centavos e as categorias visiveis para regras e IA', async () => {
    const { service, deps } = buildService();

    await service.upsertTransactions(account, [pluggyTx({ amount: -12.5, description: 'Loja X' })], { firstSync: true });

    expect(deps.categorizer.resolveRules.mock.calls[0][1][0]).toMatchObject({ description: 'Loja X', amount: 1250, type: 'expense' });
    expect(deps.categorizer.resolveRules.mock.calls[0][2]).toBe(categories);
  });

  it('webhook repetido atualiza a mesma linha em vez de duplicar', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', externalId: 'tx-1', externalProviderId: 'prov-1', fingerprint: 'f', categoryId: 'alimentacao' },
    ]);

    await service.upsertTransactions(account, [pluggyTx()], { firstSync: false });

    expect(db.transaction.create).not.toHaveBeenCalled();
    expect(db.transaction.update).toHaveBeenCalledTimes(1);
  });

  it('atualiza PENDING para confirmed na mesma linha', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', externalId: 'tx-1', externalProviderId: 'prov-1', status: 'pending', categoryId: 'alimentacao' },
    ]);

    await service.upsertTransactions(account, [pluggyTx({ status: 'POSTED' })], { firstSync: false });

    expect(db.transaction.update).toHaveBeenCalledWith({
      where: { id: 'local-1' },
      data: expect.objectContaining({ status: 'confirmed' }),
    });
  });

  it('reconhece a transacao pelo providerId quando o id da Pluggy muda', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', externalId: 'tx-antigo', externalProviderId: 'prov-1', categoryId: 'escolhida' },
    ]);

    await service.upsertTransactions(account, [pluggyTx({ id: 'tx-novo' })], { firstSync: false });

    expect(db.transaction.create).not.toHaveBeenCalled();
    const { data } = db.transaction.update.mock.calls[0][0];
    expect(data.externalId).toBe('tx-novo');
    expect(data).not.toHaveProperty('categoryId');
  });

  it('reconhece pelo fingerprint quando nao ha providerId', async () => {
    const { service } = buildService();
    const { buildFingerprint } = jest.requireActual('./open-finance.mappers');
    const tx = pluggyTx({ id: 'tx-novo', providerId: null });
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', externalId: 'tx-antigo', externalProviderId: null, fingerprint: buildFingerprint(tx), categoryId: 'x' },
    ]);

    await service.upsertTransactions(account, [tx], { firstSync: false });

    expect(db.transaction.create).not.toHaveBeenCalled();
    expect(db.transaction.update).toHaveBeenCalledTimes(1);
  });

  it('nao casa duas compras identicas na mesma linha existente', async () => {
    const { service } = buildService();
    const { buildFingerprint } = jest.requireActual('./open-finance.mappers');
    const first = pluggyTx({ id: 'a', providerId: null });
    const second = pluggyTx({ id: 'b', providerId: null });
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', externalId: 'antigo', externalProviderId: null, fingerprint: buildFingerprint(first), categoryId: 'x' },
    ]);

    await service.upsertTransactions(account, [first, second], { firstSync: false });

    expect(db.transaction.update).toHaveBeenCalledTimes(1);
    expect(db.transaction.create).toHaveBeenCalledTimes(1);
  });

  it('nao sobrescreve categoria escolhida pelo usuario', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', externalId: 'tx-1', categoryId: null, categoryLockedAt: new Date() },
    ]);

    await service.upsertTransactions(account, [pluggyTx()], { firstSync: false });

    expect(db.transaction.update.mock.calls[0][0].data).not.toHaveProperty('categoryId');
  });

  it('preenche categoria em linha existente ainda sem categoria', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([{ id: 'local-1', externalId: 'tx-1', categoryId: null, categoryLockedAt: null }]);

    await service.upsertTransactions(account, [pluggyTx()], { firstSync: false });

    expect(db.transaction.update.mock.calls[0][0].data).toMatchObject({ categoryId: 'alimentacao' });
  });

  it('preserva correcao de excludedFromTotals feita pelo usuario', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([{ id: 'local-1', externalId: 'tx-1', categoryId: 'x', excludedFromTotals: false }]);

    await service.upsertTransactions(account, [pluggyTx({ operationType: 'PAGAMENTO_FATURA' })], { firstSync: false });

    expect(db.transaction.update.mock.calls[0][0].data).not.toHaveProperty('excludedFromTotals');
    expect(db.transaction.update.mock.calls[0][0].data).not.toHaveProperty('exclusionReason');
  });

  it('não toma a linha que já é de outro lançamento do banco (duas compras iguais)', async () => {
    const twin = pluggyTx({ id: 'tx-2', providerId: null });
    db.transaction.findMany.mockResolvedValue([{ id: 'local-1', externalId: 'tx-1', externalProviderId: null, fingerprint: mapTransaction(twin).fingerprint }]);
    await buildService().service.upsertTransactions({ id: 'acc-1', userId: USER_ID }, [twin], { firstSync: false, claimedIds: ['local-1'] });
    expect(db.transaction.update).not.toHaveBeenCalled();
    expect(db.transaction.create).toHaveBeenCalledTimes(1);
  });

  it('restaura a categoria do tombstone quando a linha volta com id novo', async () => {
    const { service } = buildService();
    const lockedAt = new Date('2026-10-01');
    db.openFinanceTombstone.findMany.mockResolvedValue([
      { id: 'tomb-1', providerId: 'prov-1', fingerprint: 'x', categoryId: 'escolhida', subCategoryId: 'sub', categoryLockedAt: lockedAt, refundLockedAt: lockedAt },
    ]);

    await service.upsertTransactions(account, [pluggyTx({ id: 'tx-novo' })], { firstSync: false });

    expect(db.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ categoryId: 'escolhida', subCategoryId: 'sub', categoryLockedAt: lockedAt, categorySource: 'user', refundLockedAt: lockedAt }),
    });
    expect(db.openFinanceTombstone.delete).toHaveBeenCalledWith({ where: { id: 'tomb-1' } });
  });

  it('nao procura tombstones na primeira sincronizacao', async () => {
    const { service } = buildService();

    await service.upsertTransactions(account, [pluggyTx()], { firstSync: true });

    expect(db.openFinanceTombstone.findMany).not.toHaveBeenCalled();
  });

  it('usa a IA so para o que ficou sem categoria e grava origem e confianca', async () => {
    const { service, deps } = buildService();
    deps.categorizer.categorize.mockResolvedValue([
      { categoryId: 'alimentacao', subCategoryId: 'supermercado', categoryName: 'A', confidence: 0.9, source: 'ai' },
    ]);

    await service.upsertTransactions(
      account,
      [pluggyTx(), pluggyTx({ id: 'tx-2', providerId: 'p2', description: 'Loja', amount: 10, categoryId: null })],
      { firstSync: false },
    );

    expect(deps.categorizer.categorize.mock.calls[0][1]).toHaveLength(1);
    expect(deps.categorizer.categorize.mock.calls[0][1][0]).toMatchObject({ description: 'Loja', amount: 1000 });
    expect(deps.categorizer.categorize.mock.calls[0][3]).toEqual({ useRules: false });
    // Condicional: nao sobrescreve categoria escolhida pelo usuario durante a chamada da IA.
    expect(db.transaction.updateMany).toHaveBeenCalledWith({
      where: { id: 'local-tx-2', categoryId: null, categoryLockedAt: null },
      data: { categoryId: 'alimentacao', subCategoryId: 'supermercado', categorySource: 'ai', categoryConfidence: 0.9 },
    });
  });

  it('nao grava categoria quando o categorizador nao devolve origem (sem a feature)', async () => {
    const { service, deps } = buildService();
    deps.categorizer.categorize.mockResolvedValue([{ categoryName: 'Outros', confidence: 0, source: null }]);

    await service.upsertTransactions(account, [pluggyTx({ categoryId: null })], { firstSync: false });

    expect(db.transaction.updateMany).not.toHaveBeenCalled();
  });

  it('nao grava categoria quando a IA nao devolve ids', async () => {
    const { service, deps } = buildService();
    deps.categorizer.categorize.mockResolvedValue([{ categoryName: 'Outros', confidence: 0, source: 'ai' }]);

    await service.upsertTransactions(account, [pluggyTx({ categoryId: null })], { firstSync: false });

    expect(db.transaction.updateMany).not.toHaveBeenCalled();
  });

  it('segue sem categoria quando a IA falha', async () => {
    const { service, deps } = buildService();
    deps.categorizer.categorize.mockRejectedValue(new Error('fora do ar'));

    await expect(
      service.upsertTransactions(account, [pluggyTx({ categoryId: null })], { firstSync: false }),
    ).resolves.toEqual(['local-tx-1']);
  });

  it('devolve so os ids das linhas criadas', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([{ id: 'antiga', externalId: 'tx-1', categoryId: 'x' }]);

    await expect(
      service.upsertTransactions(account, [pluggyTx(), pluggyTx({ id: 'tx-2', providerId: 'prov-2' })], { firstSync: false }),
    ).resolves.toEqual(['local-tx-2']);
  });
});

/** Linha gravada pela conciliacao com a fatura (source = statement), ainda sem id do banco. */
function statementRowOf(over: Record<string, unknown> = {}) {
  return {
    id: 'stmt-1',
    source: 'statement',
    description: 'Padaria Central Sao Paulo Bra',
    amount: '75.00',
    type: 'expense',
    transactionDate: new Date('2026-10-10T00:00:00.000Z'),
    installmentNumber: null,
    installmentsTotal: null,
    externalId: null,
    externalProviderId: null,
    fingerprint: null,
    categoryId: 'alimentacao',
    categoryLockedAt: null,
    importedFileId: 'import-1',
    ...over,
  };
}

/** Linha que chega do banco (Pluggy), opcionalmente com parcela [n, total]. */
function incomingTx(over: Partial<PluggyTransaction> & { installment?: [number, number] } = {}): PluggyTransaction {
  const { installment, ...rest } = over;
  return {
    ...pluggyTx({ description: 'PADARIA CENTRAL SAO PAULO', ...rest }),
    ...(installment ? { creditCardMetadata: { installmentNumber: installment[0], totalInstallments: installment[1] } } : {}),
  };
}

describe('upsertTransactions — adota linhas inseridas pela conciliação da fatura', () => {
  const account = { id: 'acc-1', userId: USER_ID };

  const statementRow = statementRowOf;
  const incoming = incomingTx;

  it('atualiza a linha da conciliação (passa a ser do banco, sai do import) em vez de criar duplicata', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockImplementation(async ({ where }) => (where.source === 'statement' ? [statementRow()] : []));

    await service.upsertTransactions(account, [incoming()], { firstSync: false });

    expect(db.transaction.create).not.toHaveBeenCalled();
    expect(db.transaction.update).toHaveBeenCalledTimes(1);
    expect(db.transaction.update).toHaveBeenCalledWith({
      where: { id: 'stmt-1' },
      data: expect.objectContaining({ source: 'open_finance', externalId: 'tx-1', externalProviderId: 'prov-1', importedFileId: null }),
    });
  });

  it('adota parcela pela identidade (n/total) mesmo com a data da compra original', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockImplementation(async ({ where }) =>
      where.source === 'statement'
        ? [statementRow({ description: 'Samsung No Itau Sao Paulo Bra', amount: '213.80', installmentNumber: 15, installmentsTotal: 21, transactionDate: new Date('2025-08-17T00:00:00.000Z') })]
        : [],
    );
    const parcela = {
      ...incoming({ description: 'SAMSUNG NO ITAU   15/21', amount: 213.8, date: '2026-10-24T03:00:00.000Z' }),
      creditCardMetadata: { installmentNumber: 15, totalInstallments: 21 },
    };

    await service.upsertTransactions(account, [parcela], { firstSync: false });

    expect(db.transaction.create).not.toHaveBeenCalled();
    expect(db.transaction.update).toHaveBeenCalledWith({ where: { id: 'stmt-1' }, data: expect.objectContaining({ importedFileId: null, installmentNumber: 15 }) });
  });

  it.each([
    ['valor diferente', statementRowOf({ amount: '99.00' }), incomingTx()],
    ['parcela diferente do mesmo contrato', statementRowOf({ installmentNumber: 2, installmentsTotal: 3 }), incomingTx({ installment: [1, 3] })],
    ['estabelecimento diferente', statementRowOf({ description: 'Posto Nossa Senhora' }), incomingTx()],
    ['data distante sem parcela', statementRowOf({ transactionDate: new Date('2026-09-01T00:00:00.000Z') }), incomingTx()],
  ])('não adota quando não é a mesma compra (%s) e cria a linha', async (_nome, row, tx) => {
    const { service } = buildService();
    db.transaction.findMany.mockImplementation(async ({ where }) => (where.source === 'statement' ? [row] : []));

    await service.upsertTransactions(account, [tx], { firstSync: false });

    expect(db.transaction.update).not.toHaveBeenCalled();
    expect(db.transaction.create).toHaveBeenCalledTimes(1);
  });

  it('cada linha da conciliação é adotada uma vez só: a segunda compra idêntica vira linha nova', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockImplementation(async ({ where }) => (where.source === 'statement' ? [statementRow()] : []));

    await service.upsertTransactions(
      account,
      [incoming({ id: 'tx-a', providerId: 'prov-a' }), incoming({ id: 'tx-b', providerId: 'prov-b' })],
      { firstSync: false },
    );

    expect(db.transaction.update).toHaveBeenCalledTimes(1);
    expect(db.transaction.create).toHaveBeenCalledTimes(1);
  });

  it('só consulta as linhas da conciliação quando alguma linha do banco ficou sem par', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', source: 'open_finance', externalId: 'tx-1', externalProviderId: 'prov-1', fingerprint: 'f', categoryId: 'alimentacao' },
    ]);

    await service.upsertTransactions(account, [pluggyTx()], { firstSync: false });

    expect(db.transaction.findMany).toHaveBeenCalledTimes(1);
    expect(db.transaction.findMany.mock.calls[0][0].where.source).toBeUndefined();
  });

  it('sem linhas da conciliação na conta, cria normalmente (uma consulta só, mesmo com várias linhas novas)', async () => {
    const { service } = buildService();

    await service.upsertTransactions(account, [pluggyTx({ id: 'a', providerId: 'pa' }), pluggyTx({ id: 'b', providerId: 'pb' })], { firstSync: true });

    expect(db.transaction.create).toHaveBeenCalledTimes(2);
    const lookups = db.transaction.findMany.mock.calls.filter(([args]) => args.where.source === 'statement');
    expect(lookups).toHaveLength(1);
  });

  it('linha adotada não conta como criada (não dispara alerta de orçamento)', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockImplementation(async ({ where }) => (where.source === 'statement' ? [statementRow()] : []));

    await expect(service.upsertTransactions(account, [incoming()], { firstSync: false })).resolves.toEqual([]);
  });
});

describe('compra em moeda estrangeira', () => {
  it('grava em reais e avisa, sem dado da compra, quando o banco não mandou a conversão', async () => {
    const { service } = buildService();
    const dollar = (over: Partial<PluggyTransaction>) => pluggyTx({ amount: 20, currencyCode: 'USD', providerId: null, ...over });
    await service.upsertTransactions({ id: 'acc-1', userId: USER_ID }, [
      dollar({ id: 'a', amountInAccountCurrency: 109.54 }), dollar({ id: 'b', description: 'LOJA SECRETA' }),
    ], { firstSync: false });

    expect(db.transaction.create.mock.calls.map(([args]) => args.data.amount)).toEqual([109.54, 20]);
    const logged = JSON.stringify((console.warn as jest.Mock).mock.calls);
    expect(logged).toContain('1 lancamento(s) em moeda estrangeira');
    expect(logged).not.toContain('SECRETA');
  });
});

describe('removeTransactions', () => {
  it('guarda tombstone com a categoria e apaga as linhas', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', accountId: 'acc-1', externalProviderId: 'prov-1', fingerprint: 'f', categoryId: 'c', subCategoryId: 's', categoryLockedAt: null },
    ]);

    await service.removeTransactions(USER_ID, ['tx-1']);

    expect(db.openFinanceTombstone.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ accountId: 'acc-1', providerId: 'prov-1', fingerprint: 'f', categoryId: 'c' }),
    });
    expect(db.transaction.deleteMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, source: 'open_finance', externalId: { in: ['tx-1'] } },
    });
  });

  it('linha de par detectado: solta a parceira (sem lock nem dismissal) antes de apagar', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', accountId: 'acc-1', externalProviderId: 'p', fingerprint: 'f', categoryId: 'c', subCategoryId: 's', categoryLockedAt: null, pairedTransactionId: 'local-2' },
      { id: 'local-3', accountId: 'acc-1', externalProviderId: 'p', fingerprint: 'f', categoryId: 'c', subCategoryId: 's', categoryLockedAt: null, pairedTransactionId: null },
    ]);

    await service.removeTransactions(USER_ID, ['tx-1', 'tx-3']);

    // Remoção pelo banco não é decisão do usuário: nada de unflagPair (que trava e grava dismissed).
    expect(unflagPair).not.toHaveBeenCalled();
    expect(releasePartners).toHaveBeenCalledTimes(1);
    expect(releasePartners).toHaveBeenCalledWith(USER_ID, ['local-1', 'local-3']);
    expect(releasePartners.mock.invocationCallOrder[0]).toBeLessThan(db.transaction.deleteMany.mock.invocationCallOrder[0]);
  });

  it('falha ao soltar a parceira propaga e não grava tombstone nem apaga (o webhook é reprocessado)', async () => {
    const { service } = buildService();
    releasePartners.mockRejectedValue(new Error('x'));
    db.transaction.findMany.mockResolvedValue([{ id: 'local-1', accountId: 'acc-1', externalProviderId: 'p', fingerprint: 'f', categoryId: 'c', subCategoryId: 's', categoryLockedAt: null, pairedTransactionId: 'local-2' }]);

    await expect(service.removeTransactions(USER_ID, ['tx-1'])).rejects.toThrow('x');
    expect(db.openFinanceTombstone.create).not.toHaveBeenCalled();
    expect(db.transaction.deleteMany).not.toHaveBeenCalled();
  });

  it('e idempotente para ids ja removidos', async () => {
    const { service } = buildService();

    await expect(service.removeTransactions(USER_ID, ['nao-existe'])).resolves.toBeUndefined();
    expect(db.openFinanceTombstone.create).not.toHaveBeenCalled();
  });
});

describe('syncItem', () => {
  it('syncFromItem chama detectForUser(userId, { sinceDays: AUTO_DETECTION_WINDOW_DAYS, apply: true }) depois das contas', async () => {
    const { service, deps } = buildService();
    deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 10 }]);

    await service.syncItem('item-1');

    expect(detectForUser).toHaveBeenCalledWith(USER_ID, { sinceDays: AUTO_DETECTION_WINDOW_DAYS, apply: true });
    expect(detectForUser.mock.invocationCallOrder[0]).toBeGreaterThan(db.account.upsert.mock.invocationCallOrder[0]);
    expect(detectForUser.mock.invocationCallOrder[0]).toBeGreaterThan(deps.positions.syncPositions.mock.invocationCallOrder[0]);
  });

  it('liga estorno, depois transferência, e só então confere o orçamento das linhas novas', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, lastSyncedAt: new Date('2026-11-05T00:00:00.000Z') });
    deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 10 }]);
    deps.pluggy.listTransactions.mockResolvedValue([pluggyTx()]);

    await service.syncItem('item-1');

    expect(detectRefunds).toHaveBeenCalledWith(USER_ID, { sinceDays: AUTO_DETECTION_WINDOW_DAYS, apply: true });
    expect(deps.budgetAlerts.checkInserted).toHaveBeenCalledWith(USER_ID, ['local-tx-1']);
    const order = [detectRefunds, detectForUser, deps.budgetAlerts.checkInserted].map((fn) => fn.mock.invocationCallOrder[0]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('falha depois de gravar as linhas: o alerta delas sai mesmo assim (na repetição já não seriam novas)', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, lastSyncedAt: new Date('2026-11-05T00:00:00.000Z') });
    deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 10 }]);
    deps.pluggy.listTransactions.mockResolvedValue([pluggyTx()]);
    deps.pluggy.listInvestments.mockRejectedValue(new Error('502'));

    await expect(service.syncItem('item-1')).rejects.toThrow('502');

    expect(deps.budgetAlerts.checkInserted).toHaveBeenCalledWith(USER_ID, ['local-tx-1']);
  });

  it('historico da primeira sincronizacao nao dispara alerta de orcamento', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, lastSyncedAt: null });
    deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 10 }]);
    deps.pluggy.listTransactions.mockResolvedValue([pluggyTx()]);

    await service.syncItem('item-1');

    expect(deps.budgetAlerts.checkInserted).toHaveBeenCalledWith(USER_ID, []);
  });

  it('falha no estorno ou no alerta nao derruba o sync nem impede o resto', async () => {
    const { service, deps } = buildService();
    detectRefunds.mockRejectedValue(new Error('boom com Maria'));
    deps.budgetAlerts.checkInserted.mockRejectedValue(new Error('boom com Maria'));

    await expect(service.syncItem('item-1')).resolves.toBeUndefined();

    expect(detectForUser).toHaveBeenCalled();
    expect(JSON.stringify((console.warn as jest.Mock).mock.calls)).not.toContain('Maria');
  });

  it('primeira sincronização de um banco procura pares e estornos no histórico inteiro', async () => {
    db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, lastSyncedAt: null });
    await buildService().service.syncItem('item-1');
    expect(detectForUser).toHaveBeenCalledWith(USER_ID, { apply: true });
    expect(detectRefunds).toHaveBeenCalledWith(USER_ID, { apply: true });
  });

  it('falha da detecção não derruba o sync (loga e segue)', async () => {
    const { service } = buildService();
    detectForUser.mockRejectedValue(new Error('boom com Maria R$ 10'));

    await expect(service.syncItem('item-1')).resolves.toBeUndefined();

    const logged = JSON.stringify((console.warn as jest.Mock).mock.calls);
    expect(logged).toContain(USER_ID);
    expect(logged).not.toContain('Maria');
  });

  it('sincroniza contas, transacoes e posicoes e marca a conexao como ativa', async () => {
    const { service, deps } = buildService();
    deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 10 }]);
    deps.pluggy.listInvestments.mockResolvedValue([{ id: 'inv-1' }]);
    deps.pluggy.listLoans.mockResolvedValue([{ id: 'loan-1' }]);

    await service.syncItem('item-1');

    expect(db.institution.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_name: { userId: USER_ID, name: 'Nubank' } },
    }));
    expect(db.account.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { externalId: 'p-acc' },
      create: expect.objectContaining({ userId: USER_ID, connectionId: 'conn-1', sharedWithFamily: false }),
    }));
    expect(deps.positions.syncPositions).toHaveBeenCalledWith(USER_ID, 'conn-1', 'Nubank', [{ id: 'inv-1' }], [{ id: 'loan-1' }], 'inst-1', 'acc-1');
    expect(db.openFinanceConnection.update).toHaveBeenCalledWith({
      where: { id: 'conn-1' },
      data: expect.objectContaining({ status: 'active', lastErrorCode: null, pausedAt: null, lastSyncedAt: expect.any(Date) }),
    });
  });

  it('grava o titular da conta (owner) no create e no update', async () => {
    const { service, deps } = buildService();
    deps.pluggy.listAccounts.mockResolvedValue([
      { id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 10, owner: 'Maria da Silva' },
    ]);

    await service.syncItem('item-1');

    expect(db.account.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { externalId: 'p-acc' },
      update: expect.objectContaining({ holderName: 'Maria da Silva' }),
      create: expect.objectContaining({ holderName: 'Maria da Silva' }),
    }));
  });

  it('sem owner na resposta do banco, o update limpa o titular guardado (holderName null)', async () => {
    const { service, deps } = buildService();
    deps.pluggy.listAccounts.mockResolvedValue([
      { id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 10 },
    ]);

    await service.syncItem('item-1');

    expect(db.account.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { externalId: 'p-acc' },
      update: expect.objectContaining({ holderName: null }),
    }));
  });

  describe('conta de investimentos da conexão', () => {
    it('cria a conta de investimentos quando há posições e atrela as posições a ela', async () => {
      const { service, deps } = buildService();
      deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 10 }]);
      deps.pluggy.listInvestments.mockResolvedValue([{ id: 'inv-1' }]);
      db.account.upsert.mockImplementation(async ({ where }: { where: { externalId: string } }) =>
        where.externalId === 'investments:conn-1' ? { id: 'acc-invest', type: 'investment' } : { id: 'acc-1', type: 'checking' });

      await service.syncItem('item-1');

      expect(db.account.upsert).toHaveBeenCalledWith({
        where: { externalId: 'investments:conn-1' },
        update: { connectionId: 'conn-1', institutionId: 'inst-1' },
        create: {
          userId: USER_ID,
          name: 'Investimentos',
          type: 'investment',
          source: 'open_finance',
          externalId: 'investments:conn-1',
          connectionId: 'conn-1',
          institutionId: 'inst-1',
          sharedWithFamily: false,
        },
      });
      expect(deps.positions.syncPositions).toHaveBeenCalledWith(USER_ID, 'conn-1', 'Nubank', [{ id: 'inv-1' }], [], 'inst-1', 'acc-invest');
    });

    it('sem investimentos na conexão, não cria a conta de investimentos', async () => {
      const { service, deps } = buildService();
      deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 10 }]);

      await service.syncItem('item-1');

      const externalIds = db.account.upsert.mock.calls.map(([args]: [{ where: { externalId: string } }]) => args.where.externalId);
      expect(externalIds).toEqual(['p-acc']);
      expect(deps.positions.syncPositions).toHaveBeenCalledWith(USER_ID, 'conn-1', 'Nubank', [], [], 'inst-1', undefined);
    });
  });

  describe('MeuPluggy (um item por banco)', () => {
    const meuPluggy: PluggyItem = { ...item, connector: { id: 200, name: 'MeuPluggy', primaryColor: '123456' } };
    const itauChecking = { id: 'p-itau', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'itau', balance: 10, bankData: { transferNumber: '341/0001/00000001-9' } };
    const itauCard = { id: 'p-card', type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'PERSONNALITE MC BLACK', balance: 5 };

    it('usa o banco real como instituicao, no lugar do conector MeuPluggy', async () => {
      const { service, deps } = buildService();
      deps.pluggy.getItem.mockResolvedValue(meuPluggy);
      deps.pluggy.listAccounts.mockResolvedValue([itauChecking, itauCard]);

      await service.syncItem('item-1');

      expect(db.institution.upsert).toHaveBeenCalledTimes(1);
      expect(db.institution.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId_name: { userId: USER_ID, name: 'Itaú' } },
        create: expect.objectContaining({ name: 'Itaú', connectorId: 200, sigla: 'ITA' }),
      }));
      // conta e cartao do mesmo item ficam na mesma instituicao
      for (const call of db.account.upsert.mock.calls) {
        expect(call[0].update.institutionId).toBe('inst-1');
        expect(call[0].create.institutionId).toBe('inst-1');
      }
    });

    it('conexao, notificacoes e investimentos passam a mostrar o banco', async () => {
      const { service, deps } = buildService();
      deps.pluggy.getItem.mockResolvedValue(meuPluggy);
      deps.pluggy.listAccounts.mockResolvedValue([itauChecking]);

      await service.syncItem('item-1');

      expect(deps.positions.syncPositions).toHaveBeenCalledWith(USER_ID, 'conn-1', 'Itaú', [], [], 'inst-1', undefined);
      expect(db.openFinanceConnection.update).toHaveBeenCalledWith({
        where: { id: 'conn-1' },
        data: expect.objectContaining({ connectorName: 'Itaú', institutionId: 'inst-1' }),
      });
    });

    it('sem pistas do banco, segue com a instituicao do conector', async () => {
      const { service, deps } = buildService();
      deps.pluggy.getItem.mockResolvedValue(meuPluggy);
      deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-x', type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'VISA INFINITE PRIME', balance: 0 }]);

      await service.syncItem('item-1');

      expect(db.institution.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId_name: { userId: USER_ID, name: 'MeuPluggy' } },
      }));
      expect(db.openFinanceConnection.update).toHaveBeenCalledWith({
        where: { id: 'conn-1' },
        data: expect.objectContaining({ connectorName: 'MeuPluggy' }),
      });
    });

    it('conector de banco direto nao e reinterpretado pelas contas', async () => {
      const { service, deps } = buildService();
      deps.pluggy.listAccounts.mockResolvedValue([itauChecking]);

      await service.syncItem('item-1');

      expect(db.institution.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId_name: { userId: USER_ID, name: 'Nubank' } },
      }));
    });
  });

  it('busca o historico completo na primeira sincronizacao', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, lastSyncedAt: null });
    deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', subtype: 'CHECKING_ACCOUNT', name: 'C', balance: 1 }]);

    await service.syncItem('item-1');

    expect(deps.pluggy.listTransactions).toHaveBeenCalledWith('p-acc', {});
  });

  it('reabre 7 dias antes da ultima sincronizacao nas seguintes', async () => {
    const { service, deps } = buildService();
    deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', subtype: 'CHECKING_ACCOUNT', name: 'C', balance: 1 }]);

    await service.syncItem('item-1');

    expect(deps.pluggy.listTransactions).toHaveBeenCalledWith('p-acc', { dateFrom: '2026-10-25' });
  });

  it('sincroniza faturas e liga as transacoes a elas no cartao', async () => {
    const { service, deps } = buildService();
    db.account.upsert.mockResolvedValue({ id: 'acc-1', type: 'credit_card' });
    db.creditCardBill.upsert.mockResolvedValue({ id: 'bill-local', externalId: 'bill-1' });
    deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'Visa', balance: 1 }]);
    deps.pluggy.listBills.mockResolvedValue([{ id: 'bill-1', dueDate: '2026-11-15T00:00:00.000Z', totalAmount: 100 }]);
    deps.pluggy.listTransactions.mockResolvedValue([pluggyTx({ creditCardMetadata: { billId: 'bill-1' } })]);

    await service.syncItem('item-1');

    expect(db.creditCardBill.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { externalId: 'bill-1' } }));
    expect(db.transaction.create.mock.calls[0][0].data.billId).toBe('bill-local');
  });

  it('nao busca faturas em conta corrente', async () => {
    const { service, deps } = buildService();
    deps.pluggy.listAccounts.mockResolvedValue([{ id: 'p-acc', subtype: 'CHECKING_ACCOUNT', name: 'C', balance: 1 }]);

    await service.syncItem('item-1');

    expect(deps.pluggy.listBills).not.toHaveBeenCalled();
  });

  it('cria a conexao pelo clientUserId quando o webhook chega antes do onSuccess', async () => {
    const { service } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue(null);
    db.openFinanceConnection.create.mockResolvedValue({ ...connection, lastSyncedAt: null });

    await service.syncItem('item-1');

    expect(db.openFinanceConnection.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ itemId: 'item-1', userId: USER_ID, connectorId: 612, connectorName: 'Nubank' }),
    });
  });

  it('apaga o item criado alem do limite do plano, sem registrar a conexao', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue(null);
    db.openFinanceConnection.count.mockResolvedValue(3);

    await service.syncItem('item-1');

    expect(deps.pluggy.deleteItem).toHaveBeenCalledWith('item-1');
    expect(db.openFinanceConnection.create).not.toHaveBeenCalled();
    expect(deps.pluggy.listAccounts).not.toHaveBeenCalled();
  });

  it('nao apaga item de quem esta dentro do limite', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue(null);
    db.openFinanceConnection.create.mockResolvedValue({ ...connection, lastSyncedAt: null });
    db.openFinanceConnection.count.mockResolvedValue(2);

    await service.syncItem('item-1');

    expect(deps.pluggy.deleteItem).not.toHaveBeenCalled();
  });

  it('para de coletar quando o consentimento foi retirado', async () => {
    const { service, deps } = buildService();
    deps.consent.mockResolvedValue({ openFinance: false });

    await service.syncItem('item-1');

    expect(deps.pluggy.listAccounts).not.toHaveBeenCalled();
    expect(deps.positions.syncPositions).not.toHaveBeenCalled();
    expect(deps.pluggy.disableAutoSync).toHaveBeenCalledWith('item-1');
  });

  it('nao coleta se nao conseguir verificar o consentimento', async () => {
    const { service, deps } = buildService();
    deps.consent.mockRejectedValue(new Error('auth fora'));

    await expect(service.syncItem('item-1')).rejects.toThrow('auth fora');
    expect(deps.pluggy.listAccounts).not.toHaveBeenCalled();
  });

  it('ignora item sem clientUserId valido', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue(null);
    deps.pluggy.getItem.mockResolvedValue({ ...item, clientUserId: 'nao-e-uuid' });

    await service.syncItem('item-1');

    expect(db.openFinanceConnection.create).not.toHaveBeenCalled();
    expect(deps.pluggy.listAccounts).not.toHaveBeenCalled();
  });

  it('nao sincroniza conexao revogada', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, status: 'revoked' });

    await service.syncItem('item-1');

    expect(deps.pluggy.listAccounts).not.toHaveBeenCalled();
  });

  it('pausa quando o usuario perdeu o direito, sem ler dados', async () => {
    const { service, deps } = buildService();
    deps.gate.getFeatureLimit.mockResolvedValue(undefined);

    await service.syncItem('item-1');

    expect(deps.pluggy.disableAutoSync).toHaveBeenCalledWith('item-1');
    expect(deps.pluggy.listAccounts).not.toHaveBeenCalled();
    expect(db.openFinanceConnection.update).toHaveBeenCalledWith({
      where: { id: 'conn-1' },
      data: expect.objectContaining({ status: 'paused', pausedAt: expect.any(Date) }),
    });
  });

  it('propaga falha do billing para o evento ser reprocessado', async () => {
    const { service, deps } = buildService();
    deps.gate.getFeatureLimit.mockRejectedValue(new Error('billing fora'));

    await expect(service.syncItem('item-1')).rejects.toThrow('billing fora');
    expect(deps.pluggy.disableAutoSync).not.toHaveBeenCalled();
  });

  it('pede reconexao quando o consentimento expirou', async () => {
    const { service, deps } = buildService();
    deps.pluggy.getItem.mockResolvedValue({ ...item, consentExpiresAt: '2026-11-01T00:00:00.000Z' });

    await service.syncItem('item-1');

    expect(deps.pluggy.listAccounts).not.toHaveBeenCalled();
    expect(db.openFinanceConnection.update).toHaveBeenCalledWith({
      where: { id: 'conn-1' },
      data: expect.objectContaining({ status: 'needs_reconnect' }),
    });
    expect(deps.notify).toHaveBeenCalledTimes(1);
  });

  it('pede reconexao com item em LOGIN_ERROR', async () => {
    const { service, deps } = buildService();
    deps.pluggy.getItem.mockResolvedValue({ ...item, status: 'LOGIN_ERROR', executionStatus: 'INVALID_CREDENTIALS' });

    await service.syncItem('item-1');

    expect(db.openFinanceConnection.update.mock.calls[0][0].data).toMatchObject({
      status: 'needs_reconnect',
      lastErrorCode: 'INVALID_CREDENTIALS',
    });
  });
});

describe('handleEvent', () => {
  const event = (name: string, payload: Record<string, unknown> = {}) => ({ event: name, itemId: 'item-1', payload });

  it('item/updated sincroniza o item', async () => {
    const { service, deps } = buildService();

    await service.handleEvent(event('item/updated'));

    expect(deps.pluggy.getItem).toHaveBeenCalledWith('item-1');
  });

  describe('item/sync-requested', () => {
    const requestedAt = new Date('2026-11-06T11:58:00.000Z');

    it('com a coleta concluida, rele o item e marca a sincronizacao', async () => {
      const { service, deps } = buildService();
      db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, syncRequestedAt: requestedAt });

      await service.handleEvent(event('item/sync-requested'));

      expect(deps.pluggy.getItem).toHaveBeenCalledTimes(1);
      expect(deps.pluggy.listAccounts).toHaveBeenCalledWith('item-1');
      expect(db.openFinanceConnection.update).toHaveBeenCalledWith({
        where: { id: 'conn-1' },
        data: expect.objectContaining({ status: 'active', lastSyncedAt: new Date('2026-11-06T12:00:00.000Z') }),
      });
    });

    it.each(['UPDATING', 'LOGIN_IN_PROGRESS'])('com a Pluggy ainda em %s, falha para o inbox reagendar', async (status) => {
      const { service, deps } = buildService();
      db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, syncRequestedAt: requestedAt });
      deps.pluggy.getItem.mockResolvedValue({ ...item, status });

      await expect(service.handleEvent(event('item/sync-requested'))).rejects.toThrow(SyncPendingError);
      expect(deps.pluggy.listAccounts).not.toHaveBeenCalled();
    });

    it('nao rele quando o webhook ja sincronizou depois do pedido', async () => {
      const { service, deps } = buildService();
      db.openFinanceConnection.findUnique.mockResolvedValue({
        ...connection,
        syncRequestedAt: requestedAt,
        lastSyncedAt: new Date('2026-11-06T11:59:00.000Z'),
      });

      await service.handleEvent(event('item/sync-requested'));

      expect(deps.pluggy.getItem).not.toHaveBeenCalled();
    });

    it('ignora conexao removida ou sem pedido registrado', async () => {
      const { service, deps } = buildService();
      db.openFinanceConnection.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...connection, syncRequestedAt: null });

      await service.handleEvent(event('item/sync-requested'));
      await service.handleEvent(event('item/sync-requested'));

      expect(deps.pluggy.getItem).not.toHaveBeenCalled();
    });

    it('item com erro de login vai para reconexao, como no webhook', async () => {
      const { service, deps } = buildService();
      db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, syncRequestedAt: requestedAt });
      deps.pluggy.getItem.mockResolvedValue({ ...item, status: 'LOGIN_ERROR', executionStatus: 'INVALID_CREDENTIALS' });

      await service.handleEvent(event('item/sync-requested'));

      expect(db.openFinanceConnection.update).toHaveBeenCalledWith({
        where: { id: 'conn-1' },
        data: { status: 'needs_reconnect', lastErrorCode: 'INVALID_CREDENTIALS' },
      });
      expect(deps.pluggy.listAccounts).not.toHaveBeenCalled();
    });
  });

  it('transactions/created rele pela API a partir da data do evento', async () => {
    const { service, deps } = buildService();
    db.account.findUnique.mockResolvedValue({ id: 'acc-1', userId: USER_ID });
    deps.pluggy.listTransactions.mockResolvedValue([pluggyTx()]);

    await service.handleEvent(event('transactions/created', { accountId: 'p-acc', transactionsCreatedAtFrom: '2026-11-05T00:00:00.000Z' }));

    expect(deps.pluggy.listTransactions).toHaveBeenCalledWith('p-acc', { createdAtFrom: '2026-11-05T00:00:00.000Z' });
    expect(db.transaction.create).toHaveBeenCalledTimes(1);
  });

  it('transactions/created roda a detecção uma vez por refresh, não por transação', async () => {
    const { service, deps } = buildService();
    db.account.findUnique.mockResolvedValue({ id: 'acc-1', userId: USER_ID });
    deps.pluggy.listTransactions.mockResolvedValue([pluggyTx(), pluggyTx({ id: 'tx-2', providerId: 'prov-2' })]);

    await service.handleEvent(event('transactions/created', { accountId: 'p-acc' }));

    expect(detectForUser).toHaveBeenCalledTimes(1);
    expect(detectForUser).toHaveBeenCalledWith(USER_ID, { sinceDays: AUTO_DETECTION_WINDOW_DAYS, apply: true });
  });

  it('falha da detecção não faz o refresh por webhook falhar', async () => {
    const { service, deps } = buildService();
    db.account.findUnique.mockResolvedValue({ id: 'acc-1', userId: USER_ID });
    deps.pluggy.listTransactions.mockResolvedValue([pluggyTx()]);
    detectForUser.mockRejectedValue(new Error('boom'));

    await expect(service.handleEvent(event('transactions/created', { accountId: 'p-acc' }))).resolves.toBeUndefined();
  });

  it('transactions/updated rele os ids informados', async () => {
    const { service, deps } = buildService();

    await service.handleEvent(event('transactions/updated', { accountId: 'p-acc', transactionIds: ['tx-1'] }));

    expect(deps.pluggy.listTransactionsByIds).toHaveBeenCalledWith('p-acc', ['tx-1']);
  });

  it('webhook de transacao nao grava nada sem consentimento', async () => {
    const { service, deps } = buildService();
    deps.consent.mockResolvedValue({ openFinance: false });
    deps.pluggy.listTransactions.mockResolvedValue([pluggyTx()]);

    await service.handleEvent(event('transactions/created', { accountId: 'p-acc', transactionsCreatedAtFrom: 'x' }));

    expect(db.transaction.create).not.toHaveBeenCalled();
    expect(deps.pluggy.listTransactions).not.toHaveBeenCalled();
  });

  it('transacao de conta ainda desconhecida sincroniza o item inteiro', async () => {
    const { service, deps } = buildService();
    db.account.findUnique.mockResolvedValue(null);

    await service.handleEvent(event('transactions/updated', { accountId: 'p-acc', transactionIds: ['tx-1'] }));

    expect(deps.pluggy.getItem).toHaveBeenCalledWith('item-1');
    expect(deps.pluggy.listTransactionsByIds).not.toHaveBeenCalled();
  });

  it('transactions/deleted remove pelo dono da conexao', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([{ id: 'local-1', accountId: 'acc-1' }]);

    await service.handleEvent(event('transactions/deleted', { transactionIds: ['tx-1'] }));

    expect(db.transaction.deleteMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, source: 'open_finance', externalId: { in: ['tx-1'] } },
    });
  });

  it('item/error de credencial pede reconexao e avisa uma vez', async () => {
    const { service, deps } = buildService();
    deps.pluggy.getItem.mockResolvedValue({ ...item, status: 'LOGIN_ERROR', executionStatus: 'INVALID_CREDENTIALS', error: { code: 'INVALID_CREDENTIALS', message: 'x' } });

    await service.handleEvent(event('item/error'));
    db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, status: 'needs_reconnect' });
    await service.handleEvent(event('item/error'));

    expect(deps.notify).toHaveBeenCalledTimes(1);
  });

  it('USER_AUTHORIZATION_PENDING nao e erro', async () => {
    const { service, deps } = buildService();
    deps.pluggy.getItem.mockResolvedValue({ ...item, executionStatus: 'USER_AUTHORIZATION_PENDING', error: { code: 'USER_AUTHORIZATION_PENDING', message: 'x' } });

    await service.handleEvent(event('item/error'));

    expect(db.openFinanceConnection.update).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it('erro temporario marca a conexao sem pedir reconexao', async () => {
    const { service, deps } = buildService();
    deps.pluggy.getItem.mockResolvedValue({ ...item, status: 'OUTDATED', executionStatus: 'SITE_NOT_AVAILABLE' });

    await service.handleEvent(event('item/error'));

    expect(db.openFinanceConnection.update.mock.calls[0][0].data).toMatchObject({ status: 'error', lastErrorCode: 'SITE_NOT_AVAILABLE' });
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it('item/error sem objeto error usa o executionStatus do item', async () => {
    const { service, deps } = buildService();
    deps.pluggy.getItem.mockResolvedValue({ ...item, error: null, executionStatus: 'MERGE_ERROR' });

    await service.handleEvent(event('item/error'));

    expect(db.openFinanceConnection.update.mock.calls[0][0].data).toMatchObject({ lastErrorCode: 'MERGE_ERROR' });
  });

  it('item/deleted revoga a conexao sem chamar a API', async () => {
    const { service, deps } = buildService();

    await service.handleEvent(event('item/deleted'));

    expect(deps.pluggy.getItem).not.toHaveBeenCalled();
    expect(db.openFinanceConnection.update).toHaveBeenCalledWith({ where: { id: 'conn-1' }, data: { status: 'revoked' } });
  });

  it('ignora eventos sem item conhecido', async () => {
    const { service } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue(null);

    await expect(service.handleEvent(event('item/deleted'))).resolves.toBeUndefined();
    await expect(service.handleEvent(event('transactions/deleted', { transactionIds: ['x'] }))).resolves.toBeUndefined();
  });

  it('ignora evento sem itemId e evento sem interesse', async () => {
    const { service, deps } = buildService();

    await service.handleEvent({ event: 'item/updated', itemId: null, payload: {} });
    await service.handleEvent(event('item/login_succeeded'));

    expect(deps.pluggy.getItem).not.toHaveBeenCalled();
  });
});

describe('reconcile', () => {
  it('rele conexoes paradas ha mais de 50 minutos, as mais antigas primeiro, e isola falhas', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findMany.mockResolvedValue([{ itemId: 'falha' }, { itemId: 'item-1' }]);
    deps.pluggy.getItem.mockRejectedValueOnce(new Error('falhou')).mockResolvedValue(item);

    await service.reconcile();

    const where = db.openFinanceConnection.findMany.mock.calls[0][0].where;
    expect(where.OR[0].lastSyncedAt.lt.toISOString()).toBe('2026-11-06T11:10:00.000Z');
    expect(db.openFinanceConnection.findMany.mock.calls[0][0].orderBy).toEqual({ lastSyncedAt: { sort: 'asc', nulls: 'first' } });
    expect(deps.pluggy.getItem).toHaveBeenCalledTimes(2);
  });

  it('limpa tombstones e eventos antigos', async () => {
    const { service } = buildService();
    db.openFinanceConnection.findMany.mockResolvedValue([]);

    await service.reconcile();

    expect(db.openFinanceTombstone.deleteMany.mock.calls[0][0].where.deletedAt.lt.toISOString()).toBe('2026-10-07T12:00:00.000Z');
    expect(db.openFinanceWebhookEvent.deleteMany).toHaveBeenCalledTimes(1);
  });
});

describe('mês da fatura na sincronização', () => {
  const account = { id: 'acc-1', userId: USER_ID };
  const cardRow = (over: Record<string, unknown> = {}) => ({
    id: 'acc-1', type: 'credit_card', closingDay: 26, dueDay: 3, closeDate: null, dueDate: null, ...over,
  });
  const purchase = (metadata: Record<string, unknown> = {}) =>
    pluggyTx({ date: '2026-11-29T12:00:00.000Z', creditCardMetadata: metadata });
  const created = () => db.transaction.create.mock.calls[0][0].data;
  const updated = () => db.transaction.update.mock.calls[0][0].data;
  const month = (data: { billingMonth?: Date | null }) => data.billingMonth?.toISOString().slice(0, 10) ?? data.billingMonth;
  /** O mês de linha existente vai numa escrita própria, que não alcança linha ajustada à mão. */
  const monthWrite = () => db.transaction.updateMany.mock.calls[0][0];
  const existing = (over: Record<string, unknown> = {}) => ({
    id: 'local-1', externalId: 'tx-1', externalProviderId: 'prov-1', categoryId: 'x', categoryLockedAt: null, billId: null, ...over,
  });

  beforeEach(() => db.account.findMany.mockResolvedValue([cardRow()]));

  it('cartão sem closeDate do banco usa o ciclo informado pela pessoa: 29/11 vai para dezembro', async () => {
    const { service } = buildService();

    await service.upsertTransactions(account, [purchase()], { firstSync: true });

    expect(month(created())).toBe('2027-01-01');
    expect(created().transactionDate.toISOString().slice(0, 10)).toBe('2026-11-29');
  });

  it.each(['2027-01', '2026-12'])('a previsão do banco (%s) segue no billingDate e não muda o billingMonth', async (billForecastDate) => {
    const { service } = buildService();

    await service.upsertTransactions(account, [purchase({ billForecastDate })], { firstSync: true });

    expect(created().billingDate.toISOString().slice(0, 7)).toBe(billForecastDate);
    expect(month(created())).toBe('2027-01-01');
  });

  it('a fatura vinculada vale mais que a data da compra', async () => {
    db.creditCardBill.findMany.mockResolvedValue([{ id: 'bill-local', dueDate: new Date('2026-12-03') }]);
    const { service } = buildService();

    await service.upsertTransactions(account, [purchase({ billId: 'p-bill' })], {
      firstSync: true,
      billIds: new Map([['p-bill', 'bill-local']]),
    });

    expect(month(created())).toBe('2026-12-01');
    expect(db.creditCardBill.findMany.mock.calls[0][0].where).toEqual({ accountId: 'acc-1' });
  });

  it('fatura vinculada depois recalcula o mês da linha que já existia', async () => {
    db.transaction.findMany.mockResolvedValue([existing()]);
    db.creditCardBill.findMany.mockResolvedValue([{ id: 'bill-local', dueDate: new Date('2026-12-03') }]);
    const { service } = buildService();

    await service.upsertTransactions(account, [purchase({ billId: 'p-bill' })], {
      firstSync: false,
      billIds: new Map([['p-bill', 'bill-local']]),
    });

    expect(month(monthWrite().data)).toBe('2026-12-01');
    expect(db.transaction.create).not.toHaveBeenCalled();
  });

  it('o mês de linha existente só é gravado se ela não foi ajustada durante a sincronização', async () => {
    db.transaction.findMany.mockResolvedValue([existing()]);
    const { service } = buildService();

    await service.upsertTransactions(account, [purchase()], { firstSync: false });

    expect(updated()).not.toHaveProperty('billingMonth');
    expect(monthWrite()).toEqual({
      where: { id: 'local-1', billingMonthLockedAt: null },
      data: { billingMonth: new Date('2027-01-01') },
    });
  });

  it('sem o billId no reenvio, vale a fatura que a linha já tinha', async () => {
    db.transaction.findMany.mockResolvedValue([existing({ billId: 'bill-local' })]);
    db.creditCardBill.findMany.mockResolvedValue([{ id: 'bill-local', dueDate: new Date('2026-12-03') }]);
    const { service } = buildService();

    await service.upsertTransactions(account, [purchase()], { firstSync: false });

    expect(month(monthWrite().data)).toBe('2026-12-01');
    expect(updated()).not.toHaveProperty('billId');
  });

  it.each([
    ['cartão sem ciclo', [cardRow({ closingDay: null, dueDay: null })]],
    ['conta comum', [cardRow({ type: 'checking' })]],
  ])('%s: billingMonth nulo, sem consultar faturas', async (_name, rows) => {
    db.account.findMany.mockResolvedValue(rows);
    const { service } = buildService();

    await service.upsertTransactions(account, [purchase()], { firstSync: true });

    expect(created().billingMonth).toBeNull();
    expect(db.creditCardBill.findMany).not.toHaveBeenCalled();
  });

  it('a sincronização da conta nunca escreve o fechamento e o vencimento informados pela pessoa', async () => {
    db.account.upsert.mockResolvedValue({ id: 'acc-1', type: 'credit_card' });
    const { service, deps } = buildService();
    deps.pluggy.listAccounts.mockResolvedValue([
      { id: 'p-acc', itemId: 'item-1', type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'Cartão', balance: 10, creditData: null },
    ]);
    deps.pluggy.listTransactions.mockResolvedValue([purchase()]);

    await service.syncItem('item-1');

    const [{ create, update }] = db.account.upsert.mock.calls[0];
    for (const written of [create, update]) {
      expect(written).not.toHaveProperty('closingDay');
      expect(written).not.toHaveProperty('dueDay');
    }
    expect(month(created())).toBe('2027-01-01');
  });
});

describe('transações pendentes de faturas fechadas', () => {
  const card = (over: Record<string, unknown> = {}) => ({
    id: 'acc-1', type: 'credit_card', closingDay: 26, dueDay: 3, closeDate: null, dueDate: null, ...over,
  });
  const cardAccount = { id: 'p-acc', type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'Visa', balance: 1 };
  const checkingAccount = { id: 'p-acc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta', balance: 1 };
  const oldTx = (over: Partial<PluggyTransaction> = {}) =>
    pluggyTx({ id: 'tx-old', providerId: 'prov-old', date: '2026-08-10T00:00:00.000Z', ...over });
  const localRow = { id: 'local-old', externalId: 'tx-old', externalProviderId: 'prov-old', categoryId: 'x', billId: null };

  /** O banco local tem uma linha antiga pendente: a consulta de pendentes e a de pares a devolvem. */
  const withStalePending = () =>
    db.transaction.findMany.mockImplementation(async ({ where }) => (where.source === 'statement' ? [] : [localRow]));

  const confirmation = () =>
    db.transaction.updateMany.mock.calls.map(([args]) => args).filter((args) => args.data.status === 'confirmed');

  function syncing(account: Record<string, unknown> = checkingAccount) {
    const built = buildService();
    built.deps.pluggy.listAccounts.mockResolvedValue([account]);
    return built;
  }

  it('relê pelo id a pendente antiga, fora da janela, e grava o status novo', async () => {
    withStalePending();
    const { service, deps } = syncing();
    deps.pluggy.listTransactionsByIds.mockResolvedValue([oldTx({ status: 'POSTED' })]);

    await service.syncItem('item-1');

    expect(db.transaction.findMany).toHaveBeenCalledWith({
      where: {
        accountId: 'acc-1',
        source: 'open_finance',
        externalId: { not: null },
        OR: [{ status: 'pending' }, { transactionDate: { gte: new Date('2026-10-26T00:00:00.000Z') } }],
        transactionDate: { lte: new Date('2026-11-06T09:00:00.000Z') },
      },
      select: { externalId: true },
    });
    expect(deps.pluggy.listTransactionsByIds).toHaveBeenCalledWith('p-acc', ['tx-old']);
    expect(db.transaction.update).toHaveBeenCalledWith({
      where: { id: 'local-old' },
      data: expect.objectContaining({ status: 'confirmed' }),
    });
  });

  describe('linha que sumiu do banco', () => {
    const removedIds = () => db.transaction.deleteMany.mock.calls.flatMap(([{ where }]) => where.externalId.in);
    const localRows = (rows: object[]) =>
      db.transaction.findMany.mockImplementation(async ({ where }) => (where.source === 'statement' ? [] : rows));

    it('confirmada pelo id que não existe mais, é removida depois de gravar as novas', async () => {
      localRows([{ ...localRow, accountId: 'acc-1' }]);
      const { service, deps } = syncing();
      deps.pluggy.listTransactions.mockResolvedValue([pluggyTx()]);

      await service.syncItem('item-1');

      expect(deps.pluggy.listTransactionsByIds).toHaveBeenCalledWith('p-acc', ['tx-old']);
      expect(removedIds()).toEqual(['tx-old']);
      expect(releasePartners).toHaveBeenCalledWith(USER_ID, ['local-old']);
      // Se o banco só trocou o id, a gravação já casou a linha: remover antes perderia categoria e vínculos.
      expect(db.transaction.deleteMany.mock.invocationCallOrder[0]).toBeGreaterThan(db.transaction.create.mock.invocationCallOrder[0]);
    });

    it('a que o banco ainda devolve pelo id fica', async () => {
      localRows([localRow]);
      const { service, deps } = syncing();
      deps.pluggy.listTransactionsByIds.mockResolvedValue([oldTx()]);

      await service.syncItem('item-1');

      expect(db.transaction.deleteMany).not.toHaveBeenCalled();
    });

    it('recriada com outro id do banco e o mesmo texto: a linha é a mesma e guarda as escolhas da pessoa', async () => {
      const recreated = pluggyTx({ id: 'tx-new', providerId: 'prov-new' });
      localRows([{ ...localRow, accountId: 'acc-1', categoryLockedAt: new Date(), fingerprint: mapTransaction(recreated).fingerprint }]);
      const { service, deps } = syncing();
      deps.pluggy.listTransactions.mockResolvedValue([recreated]);

      await service.syncItem('item-1');

      expect(db.transaction.create).not.toHaveBeenCalled();
      expect(db.transaction.update).toHaveBeenCalledWith({ where: { id: 'local-old' }, data: expect.objectContaining({ externalId: 'tx-new' }) });
    });

    it('banco sem nenhuma resposta para a conta não prova nada: nada é removido', async () => {
      localRows([localRow]);
      const { service } = syncing();

      await service.syncItem('item-1');

      expect(db.transaction.deleteMany).not.toHaveBeenCalled();
    });

    it('muitas linhas sumidas de uma vez parecem falha do banco: avisa e não remove', async () => {
      localRows(Array.from({ length: 21 }, (_, index) => ({ ...localRow, id: `l${index}`, externalId: `gone-${index}`, externalProviderId: null })));
      const { service, deps } = syncing();
      deps.pluggy.listTransactions.mockResolvedValue([pluggyTx()]);

      await service.syncItem('item-1');

      expect(db.transaction.deleteMany).not.toHaveBeenCalled();
      expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('21'));
    });
  });

  it('não pede pelo id a pendente que a janela já trouxe', async () => {
    withStalePending();
    const { service, deps } = syncing();
    deps.pluggy.listTransactions.mockResolvedValue([oldTx()]);

    await service.syncItem('item-1');

    expect(deps.pluggy.listTransactionsByIds).not.toHaveBeenCalled();
  });

  it('busca também o que a Pluggy criou desde o último sync, mesmo com data antiga, sem repetir a linha', async () => {
    const { service, deps } = syncing();
    const recent = pluggyTx({ date: '2026-11-02T00:00:00.000Z' });
    const backdated = oldTx();
    deps.pluggy.listTransactions.mockImplementation(async (_id: string, filters: { createdAtFrom?: string }) =>
      filters.createdAtFrom ? [recent, backdated] : [recent]);

    await service.syncItem('item-1');

    expect(deps.pluggy.listTransactions).toHaveBeenCalledWith('p-acc', { createdAtFrom: '2026-10-25T00:00:00.000Z' });
    expect(db.transaction.create.mock.calls.map(([args]) => args.data.externalId)).toEqual(['tx-1', 'tx-old']);
  });

  it('a primeira sincronização já traz tudo: sem buscas extras, mas confirma as faturas fechadas', async () => {
    db.openFinanceConnection.findUnique.mockResolvedValue({ ...connection, lastSyncedAt: null });
    const { service, deps } = syncing();

    await service.syncItem('item-1');

    expect(deps.pluggy.listTransactions).toHaveBeenCalledTimes(1);
    expect(deps.pluggy.listTransactionsByIds).not.toHaveBeenCalled();
    expect(confirmation()).toHaveLength(1);
  });

  it('confirma o que tem fatura do banco ou pertence a fatura já fechada, depois de gravar o que o banco mandou', async () => {
    db.account.findMany.mockResolvedValue([card()]);
    withStalePending();
    const { service, deps } = syncing(cardAccount);
    deps.pluggy.listTransactions.mockResolvedValue([oldTx({ status: 'PENDING' })]);

    await service.syncItem('item-1');

    // Hoje é 06/11 e o fechamento é dia 26: a fatura aberta vence em dezembro. Dezembro em diante segue pendente.
    expect(confirmation()).toEqual([{
      where: {
        userId: USER_ID,
        accountId: 'acc-1',
        source: 'open_finance',
        status: 'pending',
        OR: [{ billId: { not: null } }, { billingMonth: { lt: new Date('2026-12-01T00:00:00.000Z') } }],
      },
      data: { status: 'confirmed' },
    }]);
    expect(db.transaction.updateMany.mock.invocationCallOrder[0])
      .toBeGreaterThan(db.transaction.update.mock.invocationCallOrder[0]);
  });

  it('no dia do fechamento a fatura do mês já está fechada', async () => {
    db.account.findMany.mockResolvedValue([card()]);
    const { service, deps } = buildService({ now: () => new Date('2026-11-26T12:00:00.000Z') });
    deps.pluggy.listAccounts.mockResolvedValue([cardAccount]);

    await service.syncItem('item-1');

    expect(confirmation()[0].where.OR[1]).toEqual({ billingMonth: { lt: new Date('2027-01-01T00:00:00.000Z') } });
  });

  it('sem ciclo, só confirma o que o banco já ligou a uma fatura', async () => {
    db.account.findMany.mockResolvedValue([card({ closingDay: null, dueDay: null })]);
    const { service } = syncing(cardAccount);

    await service.syncItem('item-1');

    expect(confirmation()[0].where.OR).toEqual([{ billId: { not: null } }]);
  });

  it('o webhook de atualização também não devolve a pendente a linha de fatura fechada', async () => {
    db.account.findMany.mockResolvedValue([card()]);
    withStalePending();
    const { service, deps } = buildService();
    deps.pluggy.listTransactionsByIds.mockResolvedValue([oldTx({ status: 'PENDING' })]);

    await service.handleEvent({ event: 'transactions/updated', itemId: 'item-1', payload: { accountId: 'p-acc', transactionIds: ['tx-old'] } });

    expect(confirmation()).toHaveLength(1);
    expect(db.transaction.updateMany.mock.invocationCallOrder[0])
      .toBeGreaterThan(db.transaction.update.mock.invocationCallOrder[0]);
  });
});

describe('mês da fatura ajustado à mão', () => {
  const account = { id: 'acc-1', userId: USER_ID };
  const lockedAt = new Date('2026-12-01');
  const chosen = new Date('2026-11-01');
  const purchase = () => pluggyTx({ date: '2026-11-29T12:00:00.000Z', creditCardMetadata: {} });

  beforeEach(() => db.account.findMany.mockResolvedValue([
    { id: 'acc-1', type: 'credit_card', closingDay: 26, dueDay: 3, closeDate: null, dueDate: null },
  ]));

  it('a sincronização atualiza a linha sem mexer no mês escolhido', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', externalId: 'tx-1', categoryId: 'x', categoryLockedAt: null, billId: null, billingMonth: chosen, billingMonthLockedAt: lockedAt },
    ]);

    await service.upsertTransactions(account, [purchase()], { firstSync: false });

    expect(db.transaction.update.mock.calls[0][0].data).not.toHaveProperty('billingMonth');
    expect(db.transaction.update.mock.calls[0][0].data).toHaveProperty('billingDate');
  });

  it('a remoção pelo banco guarda o mês escolhido no tombstone', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', accountId: 'acc-1', externalProviderId: 'p', fingerprint: 'f', categoryId: 'c', billingMonth: chosen, billingMonthLockedAt: lockedAt },
    ]);

    await service.removeTransactions(USER_ID, ['tx-1']);

    expect(db.openFinanceTombstone.create.mock.calls[0][0].data).toMatchObject({ billingMonth: chosen, billingMonthLockedAt: lockedAt });
  });

  it('mês calculado não vai para o tombstone', async () => {
    const { service } = buildService();
    db.transaction.findMany.mockResolvedValue([
      { id: 'local-1', accountId: 'acc-1', externalProviderId: 'p', fingerprint: 'f', billingMonth: chosen, billingMonthLockedAt: null },
    ]);

    await service.removeTransactions(USER_ID, ['tx-1']);

    expect(db.openFinanceTombstone.create.mock.calls[0][0].data.billingMonth).toBeNull();
  });

  it('a linha recriada pelo banco volta no mês escolhido', async () => {
    const { service } = buildService();
    db.openFinanceTombstone.findMany.mockResolvedValue([
      { id: 'tomb-1', categoryId: null, subCategoryId: null, categoryLockedAt: null, billingMonth: chosen, billingMonthLockedAt: lockedAt },
    ]);

    await service.upsertTransactions(account, [purchase()], { firstSync: false });

    expect(db.transaction.create.mock.calls[0][0].data).toMatchObject({ billingMonth: chosen, billingMonthLockedAt: lockedAt });
  });
});
