import { randomUUID } from 'node:crypto';
import { resolveAccountBalance } from '../../lib/account-balance';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { prisma } from '../../lib/prisma';
import type { PluggyClient } from '../../lib/pluggy.client';
import {
  countConnections,
  getConnectionAllowance,
  hasRoomForConnection,
  type AllowanceGate,
} from './open-finance.allowance';

type ServiceDeps = {
  pluggy: Pick<PluggyClient, 'createConnectToken' | 'listOpenFinanceConnectorIds' | 'getItem' | 'deleteItem'>;
  gate: AllowanceGate;
  consent(userId: string): Promise<{ openFinance?: boolean } | null>;
  wealth: {
    deletePositions(userId: string, connectionId: string): Promise<void>;
    detachPositions(userId: string, connectionId: string): Promise<void>;
  };
  extraConnectorIds: number[];
};

type Disconnectable = { id: string; userId: string; itemId: string };

export type ConnectTokenResult =
  | { connectToken: string; connectorIds: number[]; itemId?: string }
  | { upgradeRequired: true }
  | { consentRequired: true }
  | { limitReached: true; current: number; limit: number; featureKey: string }
  | { notFound: true };

export class OpenFinanceService {
  constructor(private readonly deps: ServiceDeps) {}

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
    }));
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
    const transactions = await prisma.transaction.findMany({
      where: { userId, status: 'confirmed', accountId: { in: accountIds } },
      select: { accountId: true, type: true, amount: true },
    });

    await prisma.transaction.updateMany({
      where: { userId, accountId: { in: accountIds } },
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

    await this.deps.wealth.detachPositions(userId, connectionId);
  }

  private async deleteLocalData(userId: string, connectionId: string): Promise<void> {
    const accounts = await prisma.account.findMany({ where: { userId, connectionId }, select: { id: true } });
    const accountIds = accounts.map((account) => account.id);

    await prisma.transaction.deleteMany({ where: { userId, accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { userId, id: { in: accountIds } } });
    await this.deps.wealth.deletePositions(userId, connectionId);
  }
}
