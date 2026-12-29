import { randomUUID } from 'node:crypto';
import { resolveAccountBalance } from '../../lib/account-balance';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { prisma } from '../../lib/prisma';
import { PluggyApiError, type PluggyClient } from '../../lib/pluggy.client';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { MEUPLUGGY_CONNECTOR_ID } from './open-finance.banks';
import type { PositionsGateway } from './positions-gateway';
import {
  countConnections,
  getConnectionAllowance,
  hasRoomForConnection,
  type AllowanceGate,
} from './open-finance.allowance';

type ServiceDeps = {
  pluggy: Pick<PluggyClient, 'createConnectToken' | 'listOpenFinanceConnectorIds' | 'getItem' | 'deleteItem' | 'updateItem'>;
  gate: AllowanceGate;
  consent(userId: string): Promise<{ openFinance?: boolean } | null>;
  positions: Pick<PositionsGateway, 'deletePositions' | 'detachPositions'>;
  extraConnectorIds: number[];
  now?: () => Date;
};

const SYNC_COOLDOWN_MS = 60 * 60 * 1000;
const SYNC_INDICATOR_MS = 15 * 60 * 1000;
// Tempo para a Pluggy coletar antes da primeira checagem; o backoff do inbox cobre o resto.
const SYNC_FIRST_CHECK_DELAY_MS = 30 * 1000;
const SYNCABLE_STATUSES = new Set(['active', 'error']);
// 400 (pedido recusado) e 409 (frequencia minima da Pluggy): o banco nao e consultado agora,
// mas o que a Pluggy ja coletou ainda pode ser relido.
const BANK_REFRESH_REFUSED = new Set([400, 409]);

type Disconnectable = { id: string; userId: string; itemId: string };

export type ConnectTokenResult =
  | { connectToken: string; connectorIds: number[]; itemId?: string }
  | { upgradeRequired: true }
  | { consentRequired: true }
  | { limitReached: true; current: number; limit: number; featureKey: string }
  | { notFound: true };

export type SyncRequestResult =
  | { requested: true; bankRefresh: 'requested' | 'unavailable' }
  | { tooSoon: true; retryAfterSeconds: number }
  | { reconnectRequired: true }
  | { upgradeRequired: true }
  | { consentRequired: true }
  | { notFound: true };

export class OpenFinanceService {
  private readonly now: () => Date;

  constructor(private readonly deps: ServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async createConnectToken(userId: string, connectionId?: string): Promise<ConnectTokenResult> {
    if (connectionId) {
      return this.createReconnectToken(userId, connectionId);
    }

    const allowance = await getConnectionAllowance(this.deps.gate, userId);
    if (allowance === undefined) return { upgradeRequired: true };

    if (allowance !== null) {
      const current = await countConnections(userId);

      if (current >= allowance) {
        return { limitReached: true, current, limit: allowance, featureKey: FEATURE_KEYS.OPEN_FINANCE_CONNECTIONS };
      }
    }

    if (!(await this.hasConsent(userId))) return { consentRequired: true };

    const [connectToken, connectorIds] = await Promise.all([
      this.deps.pluggy.createConnectToken({ clientUserId: userId }),
      this.deps.pluggy.listOpenFinanceConnectorIds(),
    ]);

    return { connectToken, connectorIds: [...connectorIds, ...this.deps.extraConnectorIds] };
  }

  /** Reconectar reutiliza o item: um item novo consumiria a cota mensal por CPF e instituicao. */
  private async createReconnectToken(userId: string, connectionId: string): Promise<ConnectTokenResult> {
    const connection = await prisma.openFinanceConnection.findFirst({ where: { id: connectionId, userId } });
    if (!connection) return { notFound: true };
    if (!(await this.hasConsent(userId))) return { consentRequired: true };

    const connectToken = await this.deps.pluggy.createConnectToken({ clientUserId: userId, itemId: connection.itemId });
    return { connectToken, connectorIds: [], itemId: connection.itemId };
  }

  /** Fail-closed: sem conseguir confirmar o consentimento, nada comeca. */
  private async hasConsent(userId: string): Promise<boolean> {
    const consent = await this.deps.consent(userId);
    return Boolean(consent?.openFinance);
  }

  async confirmConnection(userId: string, itemId: string) {
    const item = await this.deps.pluggy.getItem(itemId).catch((error: { status?: number }) => {
      if (error.status === 404) return null;
      throw error;
    });

    // Quem chama informa o itemId: sem esta checagem daria para assumir o item de outra pessoa.
    if (!item || item.clientUserId !== userId) return { notFound: true as const };

    const alreadyRegistered = await prisma.openFinanceConnection.findUnique({ where: { itemId } });

    if (!alreadyRegistered && !(await hasRoomForConnection(this.deps.gate, userId))) {
      await this.deps.pluggy.deleteItem(itemId);
      const current = await countConnections(userId);
      const limit = (await getConnectionAllowance(this.deps.gate, userId)) ?? 0;

      return { limitReached: true as const, current, limit, featureKey: FEATURE_KEYS.OPEN_FINANCE_CONNECTIONS };
    }

    const connection = await prisma.openFinanceConnection.upsert({
      where: { itemId },
      update: {},
      create: { userId, itemId, connectorId: item.connector.id, connectorName: item.connector.name },
    });

    // Vai pelo inbox para nao segurar a requisicao, e para funcionar mesmo sem o webhook.
    await prisma.openFinanceWebhookEvent.create({
      data: { eventId: `confirm:${randomUUID()}`, event: 'item/updated', itemId, payload: {} },
    });

    return connection;
  }

  /**
   * Atualizacao pedida pela pessoa. A Pluggy proibe atualizacao em lote e o Open Finance limita
   * coletas por mes, por isso o cooldown. O resultado chega pelo inbox, com ou sem webhook.
   */
  async requestSync(userId: string, connectionId: string): Promise<SyncRequestResult> {
    const connection = await prisma.openFinanceConnection.findFirst({ where: { id: connectionId, userId } });
    if (!connection) return { notFound: true };
    if (!SYNCABLE_STATUSES.has(connection.status)) return { reconnectRequired: true };
    if ((await getConnectionAllowance(this.deps.gate, userId)) === undefined) return { upgradeRequired: true };
    if (!(await this.hasConsent(userId))) return { consentRequired: true };

    const now = this.now();
    const cutoff = new Date(now.getTime() - SYNC_COOLDOWN_MS);

    // Condicional para dois cliques simultaneos nao passarem juntos pelo cooldown.
    const claimed = await prisma.openFinanceConnection.updateMany({
      where: { id: connection.id, userId, OR: [{ syncRequestedAt: null }, { syncRequestedAt: { lt: cutoff } }] },
      data: { syncRequestedAt: now },
    });

    if (claimed.count === 0) {
      const requestedAt = connection.syncRequestedAt?.getTime() ?? now.getTime();
      const retryAfterSeconds = Math.max(1, Math.ceil((requestedAt + SYNC_COOLDOWN_MS - now.getTime()) / 1000));
      return { tooSoon: true, retryAfterSeconds };
    }

    // Item do Meu Pluggy nao aceita PATCH: so da para reler o que a origem ja coletou.
    const bankRefresh =
      connection.connectorId === MEUPLUGGY_CONNECTOR_ID
        ? 'unavailable'
        : await this.triggerBankRefresh(connection.id, connection.itemId, connection.syncRequestedAt);

    await prisma.openFinanceWebhookEvent.create({
      data: {
        eventId: `sync:${randomUUID()}`,
        event: 'item/sync-requested',
        itemId: connection.itemId,
        payload: {},
        nextAttemptAt: bankRefresh === 'requested' ? new Date(now.getTime() + SYNC_FIRST_CHECK_DELAY_MS) : now,
      },
    });

    return { requested: true, bankRefresh };
  }

  private async triggerBankRefresh(
    connectionId: string,
    itemId: string,
    previousRequestAt: Date | null,
  ): Promise<'requested' | 'unavailable'> {
    try {
      await this.deps.pluggy.updateItem(itemId);
      return 'requested';
    } catch (error) {
      if (error instanceof PluggyApiError && BANK_REFRESH_REFUSED.has(error.status)) return 'unavailable';

      // Falha nossa ou da Pluggy: devolve o cooldown para a pessoa poder tentar de novo.
      await prisma.openFinanceConnection.update({
        where: { id: connectionId },
        data: { syncRequestedAt: previousRequestAt },
      });
      throw error;
    }
  }

  async list(userId: string) {
    const connections = await prisma.openFinanceConnection.findMany({
      where: { userId, status: { not: 'revoked' } },
      include: { _count: { select: { accounts: true } } },
      orderBy: { createdAt: 'asc' },
    });

    return connections.map((connection) => ({
      id: connection.id,
      connectorName: connection.connectorName,
      status: connection.status,
      lastErrorCode: connection.lastErrorCode,
      lastSyncedAt: connection.lastSyncedAt,
      consentExpiresAt: connection.consentExpiresAt,
      pausedAt: connection.pausedAt,
      accountsCount: connection._count.accounts,
      syncing: this.isSyncing(connection),
    }));
  }

  /** Pedido ainda sem coleta concluida. Teto de tempo para a UI nao ficar presa se a Pluggy nao responder. */
  private isSyncing(connection: { status: string; syncRequestedAt: Date | null; lastSyncedAt: Date | null }): boolean {
    const requestedAt = connection.syncRequestedAt;
    if (!requestedAt || !SYNCABLE_STATUSES.has(connection.status)) return false;
    if (connection.lastSyncedAt && connection.lastSyncedAt >= requestedAt) return false;
    return this.now().getTime() - requestedAt.getTime() < SYNC_INDICATOR_MS;
  }

  async remove(userId: string, connectionId: string, keepData: boolean): Promise<{ ok: true } | { notFound: true }> {
    const connection = await prisma.openFinanceConnection.findFirst({ where: { id: connectionId, userId } });
    if (!connection) return { notFound: true };

    await this.disconnect(connection, keepData);
    return { ok: true };
  }

  /** Usado ao excluir a conta e ao retirar o consentimento: a coleta para na hora. */
  async revokeAllForUser(userId: string): Promise<{ revoked: number }> {
    const connections = await prisma.openFinanceConnection.findMany({ where: { userId } });

    for (const connection of connections) {
      await this.disconnect(connection, true);
    }

    return { revoked: connections.length };
  }

  private async disconnect(connection: Disconnectable, keepData: boolean): Promise<void> {
    // Primeiro a revogacao: se falhar, nada local foi perdido e a pessoa pode repetir.
    await this.deps.pluggy.deleteItem(connection.itemId);

    if (keepData) {
      await this.detachLocalData(connection.userId, connection.id);
    } else {
      await this.deleteLocalData(connection.userId, connection.id);
    }

    await prisma.openFinanceConnection.delete({ where: { id: connection.id } });
  }

  /**
   * Sem conexao o dado deixa de ser espelho do banco: vira manual, para a pessoa poder editar
   * e apagar. O saldo inicial e recalculado para o saldo exibido nao mudar ao desconectar.
   */
  private async detachLocalData(userId: string, connectionId: string): Promise<void> {
    const accounts = await prisma.account.findMany({ where: { userId, connectionId } });
    const accountIds = accounts.map((account) => account.id);
    // totals-filter: nao-se-aplica (saldo da conta ao desconectar: todo movimento move o saldo)
    const transactions = await prisma.transaction.findMany({
      where: { userId, status: 'confirmed', accountId: { in: accountIds } },
      select: { accountId: true, type: true, amount: true },
    });

    // So o espelho do banco (`open_finance`, que o update e o delete tratam como somente leitura)
    // vira manual. O externalId fica de proposito: marca a linha como vinda do banco, e o contador
    // da cota do plano (lib/plan-usage.ts) ignora essas linhas (IMP-06). As linhas da conciliacao
    // (`statement`) ja sao editaveis e apagaveis e nao tem externalId: ficam como estao, e assim
    // continuam fora da cota, que so conta `manual`.
    await prisma.transaction.updateMany({
      where: { userId, accountId: { in: accountIds }, source: 'open_finance' },
      data: { source: 'manual' },
    });

    for (const account of accounts) {
      const net = transactions
        .filter((transaction) => transaction.accountId === account.id)
        .reduce((sum, { type, amount }) => sum + (type === 'income' ? Number(amount) : -Number(amount)), 0);

      await prisma.account.update({
        where: { id: account.id },
        data: {
          source: 'manual',
          externalId: null,
          providerBalance: null,
          initialBalance: resolveAccountBalance(account, 0) - net,
        },
      });
    }

    await this.deps.positions.detachPositions(userId, connectionId);
  }

  private async deleteLocalData(userId: string, connectionId: string): Promise<void> {
    const accounts = await prisma.account.findMany({ where: { userId, connectionId }, select: { id: true } });
    const accountIds = accounts.map((account) => account.id);

    // Par detectado com uma ponta numa conta de fora da conexao: a parceira volta aos totais (sem lock),
    // no mesmo $transaction do deleteMany, que nao passa pelo unflagPair.
    await prisma.$transaction(async (tx) => {
      const doomed = await tx.transaction.findMany({ where: { userId, accountId: { in: accountIds } }, select: { id: true } });
      await transferDetectionService.releasePartners(userId, doomed.map((row) => row.id), tx);
      await tx.transaction.deleteMany({ where: { userId, accountId: { in: accountIds } } });
    });
    await prisma.account.deleteMany({ where: { userId, id: { in: accountIds } } });
    await this.deps.positions.deletePositions(userId, connectionId);
  }
}
