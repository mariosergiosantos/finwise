jest.mock('../../lib/prisma', () => ({
  prisma: {
    openFinanceConnection: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
    openFinanceWebhookEvent: { create: jest.fn() },
    account: { findMany: jest.fn(), deleteMany: jest.fn(), update: jest.fn() },
    transaction: { deleteMany: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('../transfer-detection/transfer-detection.service', () => ({
  transferDetectionService: { releasePartners: jest.fn() },
}));

import { prisma } from '../../lib/prisma';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { PluggyApiError } from '../../lib/pluggy.client';
import { OpenFinanceService } from './open-finance.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const connection = { id: 'conn-1', userId: USER_ID, itemId: 'item-1', status: 'active' };
const NOW = new Date('2026-11-11T12:00:00.000Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60 * 1000);

function buildService(extraConnectorIds: number[] = []) {
  const deps = {
    pluggy: {
      createConnectToken: jest.fn().mockResolvedValue('connect-token'),
      listOpenFinanceConnectorIds: jest.fn().mockResolvedValue([601, 612]),
      getItem: jest.fn().mockResolvedValue({ id: 'item-1', clientUserId: USER_ID, connector: { id: 612, name: 'Nubank' } }),
      deleteItem: jest.fn().mockResolvedValue(undefined),
      updateItem: jest.fn().mockResolvedValue({ id: 'item-1', status: 'UPDATING' }),
    },
    consent: jest.fn().mockResolvedValue({ openFinance: true }),
    gate: { getSubscriptionInfo: jest.fn() },
    positions: {
      deletePositions: jest.fn().mockResolvedValue(undefined),
      detachPositions: jest.fn().mockResolvedValue(undefined),
    },
    extraConnectorIds,
    now: () => NOW,
  };
  deps.gate.getSubscriptionInfo.mockResolvedValue({
    status: 'ACTIVE',
    features: [{ featureKey: 'open_finance_connections', limit: 3 }],
  });
  return { service: new OpenFinanceService(deps as never), deps };
}

beforeEach(() => {
  jest.resetAllMocks();
  db.openFinanceConnection.count.mockResolvedValue(0);
  db.account.findMany.mockResolvedValue([{ id: 'acc-1', type: 'checking', initialBalance: 0, providerBalance: 1000 }]);
  db.transaction.findMany.mockResolvedValue([]);
  (prisma as unknown as { $transaction: jest.Mock }).$transaction.mockImplementation(async (fn: (c: unknown) => unknown) => fn(prisma));
});

describe('createConnectToken', () => {
  it('devolve o token com clientUserId e os conectores permitidos', async () => {
    const { service, deps } = buildService([200]);

    await expect(service.createConnectToken(USER_ID)).resolves.toEqual({
      connectToken: 'connect-token',
      connectorIds: [601, 612, 200],
    });
    expect(deps.pluggy.createConnectToken).toHaveBeenCalledWith({ clientUserId: USER_ID });
  });

  it('exige upgrade em plano sem a feature', async () => {
    const { service, deps } = buildService();
    deps.gate.getSubscriptionInfo.mockResolvedValue({ status: 'ACTIVE', features: [] });

    await expect(service.createConnectToken(USER_ID)).resolves.toEqual({ upgradeRequired: true });
    expect(deps.pluggy.createConnectToken).not.toHaveBeenCalled();
  });

  it('exige o consentimento de Open Finance antes de abrir o widget', async () => {
    const { service, deps } = buildService();
    deps.consent.mockResolvedValue({ openFinance: false });

    await expect(service.createConnectToken(USER_ID)).resolves.toEqual({ consentRequired: true });
    expect(deps.pluggy.createConnectToken).not.toHaveBeenCalled();
  });

  it('trata usuario sem registro de consentimento como sem consentimento', async () => {
    const { service, deps } = buildService();
    deps.consent.mockResolvedValue(null);

    await expect(service.createConnectToken(USER_ID)).resolves.toEqual({ consentRequired: true });
  });

  it('nao abre o widget se nao conseguir verificar o consentimento', async () => {
    const { service, deps } = buildService();
    deps.consent.mockRejectedValue(new Error('auth fora'));

    await expect(service.createConnectToken(USER_ID)).rejects.toThrow('auth fora');
    expect(deps.pluggy.createConnectToken).not.toHaveBeenCalled();
  });

  it('bloqueia ao atingir o limite do plano', async () => {
    const { service } = buildService();
    db.openFinanceConnection.count.mockResolvedValue(3);

    await expect(service.createConnectToken(USER_ID)).resolves.toMatchObject({ limitReached: true, current: 3, limit: 3 });
  });

  it('aceita conexao abaixo do limite do plano', async () => {
    const { service } = buildService();
    db.openFinanceConnection.count.mockResolvedValue(2);

    await expect(service.createConnectToken(USER_ID)).resolves.toHaveProperty('connectToken');
  });

  it('limita o trial a uma conexao', async () => {
    const { service, deps } = buildService();
    deps.gate.getSubscriptionInfo.mockResolvedValue({
      status: 'TRIAL',
      features: [{ featureKey: 'open_finance_connections', limit: 8 }],
    });
    db.openFinanceConnection.count.mockResolvedValue(1);

    await expect(service.createConnectToken(USER_ID)).resolves.toMatchObject({ limitReached: true, limit: 1 });
  });

  it('trata limite nulo como ilimitado, inclusive no trial', async () => {
    const { service, deps } = buildService();
    deps.gate.getSubscriptionInfo.mockResolvedValue({
      status: 'ACTIVE',
      features: [{ featureKey: 'open_finance_connections', limit: null }],
    });
    db.openFinanceConnection.count.mockResolvedValue(50);

    await expect(service.createConnectToken(USER_ID)).resolves.toHaveProperty('connectToken');
  });

  it('nao conta conexoes revogadas', async () => {
    const { service } = buildService();

    await service.createConnectToken(USER_ID);

    expect(db.openFinanceConnection.count).toHaveBeenCalledWith({
      where: { userId: USER_ID, status: { not: 'revoked' } },
    });
  });

  it('reconecta o proprio item sem consumir limite', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue(connection);
    db.openFinanceConnection.count.mockResolvedValue(3);

    await expect(service.createConnectToken(USER_ID, 'conn-1')).resolves.toMatchObject({ itemId: 'item-1' });

    expect(db.openFinanceConnection.findFirst).toHaveBeenCalledWith({ where: { id: 'conn-1', userId: USER_ID } });
    expect(deps.pluggy.createConnectToken).toHaveBeenCalledWith({ clientUserId: USER_ID, itemId: 'item-1' });
  });

  it('nao reconecta sem consentimento', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue(connection);
    deps.consent.mockResolvedValue({ openFinance: false });

    await expect(service.createConnectToken(USER_ID, 'conn-1')).resolves.toEqual({ consentRequired: true });
    expect(deps.pluggy.createConnectToken).not.toHaveBeenCalled();
  });

  it('nao reconecta conexao de outro usuario', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue(null);

    await expect(service.createConnectToken(USER_ID, 'conn-alheia')).resolves.toEqual({ notFound: true });
    expect(deps.pluggy.createConnectToken).not.toHaveBeenCalled();
  });
});

describe('confirmConnection', () => {
  it('recusa item de outro usuario sem revelar que existe', async () => {
    const { service, deps } = buildService();
    deps.pluggy.getItem.mockResolvedValue({ id: 'item-1', clientUserId: 'outro', connector: { id: 1, name: 'X' } });

    await expect(service.confirmConnection(USER_ID, 'item-1')).resolves.toEqual({ notFound: true });
    expect(db.openFinanceConnection.upsert).not.toHaveBeenCalled();
  });

  it('trata item inexistente na Pluggy como nao encontrado', async () => {
    const { service, deps } = buildService();
    deps.pluggy.getItem.mockRejectedValue(Object.assign(new Error('404'), { status: 404 }));

    await expect(service.confirmConnection(USER_ID, 'item-1')).resolves.toEqual({ notFound: true });
  });

  it('propaga outras falhas da Pluggy', async () => {
    const { service, deps } = buildService();
    deps.pluggy.getItem.mockRejectedValue(Object.assign(new Error('500'), { status: 500 }));

    await expect(service.confirmConnection(USER_ID, 'item-1')).rejects.toThrow('500');
  });

  it('recusa e apaga o item alem do limite: varios tokens pendentes nao furam o plano', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.count.mockResolvedValue(3);

    await expect(service.confirmConnection(USER_ID, 'item-1')).resolves.toMatchObject({ limitReached: true, limit: 3 });

    expect(deps.pluggy.deleteItem).toHaveBeenCalledWith('item-1');
    expect(db.openFinanceConnection.upsert).not.toHaveBeenCalled();
  });

  it('confirmar item ja registrado pelo webhook nao conta contra o limite', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findUnique.mockResolvedValue(connection);
    db.openFinanceConnection.count.mockResolvedValue(3);
    db.openFinanceConnection.upsert.mockResolvedValue(connection);

    await expect(service.confirmConnection(USER_ID, 'item-1')).resolves.toEqual(expect.objectContaining({ id: 'conn-1' }));
    expect(deps.pluggy.deleteItem).not.toHaveBeenCalled();
  });

  it('registra a conexao e agenda a sincronizacao, sem depender do webhook', async () => {
    const { service } = buildService();
    db.openFinanceConnection.upsert.mockResolvedValue(connection);

    await expect(service.confirmConnection(USER_ID, 'item-1')).resolves.toEqual(expect.objectContaining({ id: 'conn-1' }));

    expect(db.openFinanceConnection.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { itemId: 'item-1' },
      create: expect.objectContaining({ userId: USER_ID, connectorId: 612, connectorName: 'Nubank' }),
    }));
    expect(db.openFinanceWebhookEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ event: 'item/updated', itemId: 'item-1', payload: {} }),
    });
  });
});

describe('list', () => {
  it('lista as conexoes do usuario sem o itemId', async () => {
    const { service } = buildService();
    db.openFinanceConnection.findMany.mockResolvedValue([
      {
        id: 'conn-1',
        itemId: 'item-1',
        connectorName: 'Nubank',
        status: 'active',
        lastErrorCode: null,
        lastSyncedAt: null,
        consentExpiresAt: null,
        pausedAt: null,
        _count: { accounts: 2 },
      },
    ]);

    const [row] = await service.list(USER_ID);

    expect(row).toMatchObject({ id: 'conn-1', connectorName: 'Nubank', accountsCount: 2 });
    expect(row).not.toHaveProperty('itemId');
    expect(db.openFinanceConnection.findMany.mock.calls[0][0].where).toEqual({ userId: USER_ID, status: { not: 'revoked' } });
  });
});

describe('requestSync', () => {
  beforeEach(() => {
    db.openFinanceConnection.findFirst.mockResolvedValue({ ...connection, syncRequestedAt: null });
    db.openFinanceConnection.updateMany.mockResolvedValue({ count: 1 });
  });

  it('pede a coleta na Pluggy e agenda a releitura pelo inbox, sem depender do webhook', async () => {
    const { service, deps } = buildService();

    await expect(service.requestSync(USER_ID, 'conn-1')).resolves.toEqual({ requested: true, bankRefresh: 'requested' });

    expect(deps.pluggy.updateItem).toHaveBeenCalledWith('item-1');
    expect(db.openFinanceWebhookEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        event: 'item/sync-requested',
        itemId: 'item-1',
        payload: {},
        nextAttemptAt: new Date(NOW.getTime() + 30_000),
      }),
    });
  });

  it('reserva o cooldown com update condicional, escopado pelo usuario', async () => {
    const { service } = buildService();

    await service.requestSync(USER_ID, 'conn-1');

    expect(db.openFinanceConnection.findFirst).toHaveBeenCalledWith({ where: { id: 'conn-1', userId: USER_ID } });
    expect(db.openFinanceConnection.updateMany).toHaveBeenCalledWith({
      where: { id: 'conn-1', userId: USER_ID, OR: [{ syncRequestedAt: null }, { syncRequestedAt: { lt: minutesAgo(60) } }] },
      data: { syncRequestedAt: NOW },
    });
  });

  it('nao atualiza conexao de outro usuario', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue(null);

    await expect(service.requestSync(USER_ID, 'conn-x')).resolves.toEqual({ notFound: true });
    expect(deps.pluggy.updateItem).not.toHaveBeenCalled();
  });

  it.each(['needs_reconnect', 'paused', 'connecting'])('pede reconexao para conexao %s', async (status) => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue({ ...connection, status, syncRequestedAt: null });

    await expect(service.requestSync(USER_ID, 'conn-1')).resolves.toEqual({ reconnectRequired: true });
    expect(deps.pluggy.updateItem).not.toHaveBeenCalled();
  });

  it('aceita conexao com instabilidade', async () => {
    const { service } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue({ ...connection, status: 'error', syncRequestedAt: null });

    await expect(service.requestSync(USER_ID, 'conn-1')).resolves.toMatchObject({ requested: true });
  });

  it('exige plano com Open Finance', async () => {
    const { service, deps } = buildService();
    deps.gate.getSubscriptionInfo.mockResolvedValue({ status: 'ACTIVE', features: [] });

    await expect(service.requestSync(USER_ID, 'conn-1')).resolves.toEqual({ upgradeRequired: true });
    expect(deps.pluggy.updateItem).not.toHaveBeenCalled();
  });

  it('nao coleta sem consentimento vigente', async () => {
    const { service, deps } = buildService();
    deps.consent.mockResolvedValue({ openFinance: false });

    await expect(service.requestSync(USER_ID, 'conn-1')).resolves.toEqual({ consentRequired: true });
    expect(db.openFinanceConnection.updateMany).not.toHaveBeenCalled();
    expect(deps.pluggy.updateItem).not.toHaveBeenCalled();
  });

  it('respeita o cooldown e informa quanto falta', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue({ ...connection, syncRequestedAt: minutesAgo(20) });
    db.openFinanceConnection.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.requestSync(USER_ID, 'conn-1')).resolves.toEqual({ tooSoon: true, retryAfterSeconds: 40 * 60 });
    expect(deps.pluggy.updateItem).not.toHaveBeenCalled();
    expect(db.openFinanceWebhookEvent.create).not.toHaveBeenCalled();
  });

  it('em corrida perdida sem pedido anterior lido, ainda devolve espera positiva', async () => {
    const { service } = buildService();
    db.openFinanceConnection.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.requestSync(USER_ID, 'conn-1')).resolves.toEqual({ tooSoon: true, retryAfterSeconds: 3600 });
  });

  it.each([400, 409])('com a Pluggy recusando a coleta (%i), rele o que ja foi coletado na hora', async (status) => {
    const { service, deps } = buildService();
    deps.pluggy.updateItem.mockRejectedValue(new PluggyApiError(status, 'PATCH /items/item-1'));

    await expect(service.requestSync(USER_ID, 'conn-1')).resolves.toEqual({ requested: true, bankRefresh: 'unavailable' });
    expect(db.openFinanceWebhookEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ event: 'item/sync-requested', nextAttemptAt: NOW }),
    });
  });

  it('em item do Meu Pluggy nao tenta a coleta, que a Pluggy nao permite, e rele na hora', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue({ ...connection, connectorId: 200, syncRequestedAt: null });

    await expect(service.requestSync(USER_ID, 'conn-1')).resolves.toEqual({ requested: true, bankRefresh: 'unavailable' });
    expect(deps.pluggy.updateItem).not.toHaveBeenCalled();
    expect(db.openFinanceWebhookEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ event: 'item/sync-requested', nextAttemptAt: NOW }),
    });
  });

  it('em outra falha da Pluggy, devolve o cooldown e propaga o erro', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue({ ...connection, syncRequestedAt: minutesAgo(90) });
    deps.pluggy.updateItem.mockRejectedValue(new PluggyApiError(500, 'PATCH /items/item-1'));

    await expect(service.requestSync(USER_ID, 'conn-1')).rejects.toThrow('respondeu 500');
    expect(db.openFinanceConnection.update).toHaveBeenCalledWith({
      where: { id: 'conn-1' },
      data: { syncRequestedAt: minutesAgo(90) },
    });
    expect(db.openFinanceWebhookEvent.create).not.toHaveBeenCalled();
  });
});

describe('list: indicador de atualizacao', () => {
  const row = (overrides: Record<string, unknown>) => ({
    id: 'conn-1',
    connectorName: 'Nubank',
    status: 'active',
    lastErrorCode: null,
    lastSyncedAt: minutesAgo(120),
    syncRequestedAt: null,
    consentExpiresAt: null,
    pausedAt: null,
    _count: { accounts: 1 },
    ...overrides,
  });

  it.each([
    ['sem pedido', {}, false],
    ['pedido recente sem coleta concluida', { syncRequestedAt: minutesAgo(2) }, true],
    ['pedido recente e primeira coleta pendente', { syncRequestedAt: minutesAgo(2), lastSyncedAt: null }, true],
    ['coleta concluida depois do pedido', { syncRequestedAt: minutesAgo(5), lastSyncedAt: minutesAgo(1) }, false],
    ['pedido antigo demais', { syncRequestedAt: minutesAgo(16) }, false],
    ['conexao que passou a exigir reconexao', { syncRequestedAt: minutesAgo(2), status: 'needs_reconnect' }, false],
  ])('%s', async (_label, overrides, expected) => {
    const { service } = buildService();
    db.openFinanceConnection.findMany.mockResolvedValue([row(overrides as Record<string, unknown>)]);

    const [connectionRow] = await service.list(USER_ID);

    expect(connectionRow.syncing).toBe(expected);
  });
});

describe('remove', () => {
  it('nao remove conexao de outro usuario', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue(null);

    await expect(service.remove(USER_ID, 'conn-1', true)).resolves.toEqual({ notFound: true });
    expect(deps.pluggy.deleteItem).not.toHaveBeenCalled();
  });

  it('revoga na Pluggy e mantem os dados quando pedido', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue(connection);

    await expect(service.remove(USER_ID, 'conn-1', true)).resolves.toEqual({ ok: true });

    expect(deps.pluggy.deleteItem).toHaveBeenCalledWith('item-1');
    expect(db.openFinanceConnection.delete).toHaveBeenCalledWith({ where: { id: 'conn-1' } });
    expect(db.transaction.deleteMany).not.toHaveBeenCalled();
    expect(deps.positions.deletePositions).not.toHaveBeenCalled();
  });

  it('transforma o historico mantido em dado manual, que a pessoa pode apagar depois', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue(connection);
    db.transaction.findMany.mockResolvedValue([
      { accountId: 'acc-1', type: 'income', amount: '300' },
      { accountId: 'acc-1', type: 'expense', amount: '100' },
    ]);

    await service.remove(USER_ID, 'conn-1', true);

    // So o espelho do banco vira manual. As linhas da conciliacao (`statement`) ja sao editaveis e
    // apagaveis e ficam como estao: assim continuam fora da cota do plano (revisao do IMP-06).
    expect(db.transaction.updateMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, accountId: { in: ['acc-1'] }, source: 'open_finance' },
      data: { source: 'manual' },
    });
    // Saldo inicial recalculado para o saldo da conta nao mudar ao desconectar: 1000 - 200.
    expect(db.account.update).toHaveBeenCalledWith({
      where: { id: 'acc-1' },
      data: { source: 'manual', externalId: null, providerBalance: null, initialBalance: 800 },
    });
    expect(deps.positions.detachPositions).toHaveBeenCalledWith(USER_ID, 'conn-1');
  });

  it('apaga transacoes, contas e posicoes quando pedido', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue(connection);

    await service.remove(USER_ID, 'conn-1', false);

    expect(db.transaction.deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID, accountId: { in: ['acc-1'] } } });
    expect(db.account.deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID, id: { in: ['acc-1'] } } });
    expect(deps.positions.deletePositions).toHaveBeenCalledWith(USER_ID, 'conn-1');
  });

  it('apagar os dados solta a parceira de par detectado em conta de fora da conexao, antes do deleteMany', async () => {
    const { service } = buildService();
    const release = transferDetectionService.releasePartners as jest.Mock;
    release.mockResolvedValue(undefined);
    db.openFinanceConnection.findFirst.mockResolvedValue(connection);
    db.transaction.findMany.mockResolvedValue([{ id: 't-1' }, { id: 't-2' }]);

    await service.remove(USER_ID, 'conn-1', false);

    expect(db.transaction.findMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, accountId: { in: ['acc-1'] } },
      select: { id: true },
    });
    // Mesmo client da transacao do deleteMany: soltar e apagar sao atomicos.
    expect(release).toHaveBeenCalledWith(USER_ID, ['t-1', 't-2'], prisma);
    expect(release.mock.invocationCallOrder[0]).toBeLessThan(db.transaction.deleteMany.mock.invocationCallOrder[0]);
  });

  it('falha ao soltar a parceira aborta antes de apagar', async () => {
    const { service } = buildService();
    (transferDetectionService.releasePartners as jest.Mock).mockRejectedValue(new Error('db'));
    db.openFinanceConnection.findFirst.mockResolvedValue(connection);
    db.transaction.findMany.mockResolvedValue([{ id: 't-1' }]);

    await expect(service.remove(USER_ID, 'conn-1', false)).rejects.toThrow('db');
    expect(db.transaction.deleteMany).not.toHaveBeenCalled();
    expect(db.account.deleteMany).not.toHaveBeenCalled();
  });

  it('nao apaga dados locais se a revogacao na Pluggy falhar', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findFirst.mockResolvedValue(connection);
    deps.pluggy.deleteItem.mockRejectedValue(new Error('pluggy fora'));

    await expect(service.remove(USER_ID, 'conn-1', false)).rejects.toThrow('pluggy fora');
    expect(db.transaction.deleteMany).not.toHaveBeenCalled();
  });
});

describe('revokeAllForUser', () => {
  it('revoga cada conexao do usuario na Pluggy', async () => {
    const { service, deps } = buildService();
    db.openFinanceConnection.findMany.mockResolvedValue([connection, { ...connection, id: 'conn-2', itemId: 'item-2' }]);

    await expect(service.revokeAllForUser(USER_ID)).resolves.toEqual({ revoked: 2 });

    expect(deps.pluggy.deleteItem).toHaveBeenCalledTimes(2);
    expect(db.openFinanceConnection.delete).toHaveBeenCalledTimes(2);
  });
});
