import type { OpenFinanceConnection, Prisma } from '@prisma/client';
import type { ExistingCategory } from '../../lib/ai-service.client';
import { calendarDateTimeToDate } from '../../lib/calendar-date-time';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { merchantKey } from '../../lib/merchant-key';
import { prisma } from '../../lib/prisma';
import { loadCardCycles } from '../accounts/card-billing';
import { billingMonthForPurchase, resolveBillingMonth } from '../accounts/card-cycle';
import type { CategorizeOutput, TransactionCategorizer } from '../categorization/transaction-categorizer';
import type { NotifyUserEvent } from '../../lib/notify-user';
import type {
  PluggyAccount,
  PluggyBill,
  PluggyClient,
  PluggyItem,
  PluggyTransaction,
} from '../../lib/pluggy.client';
import { hasRoomForConnection, type AllowanceGate } from './open-finance.allowance';
import { MEUPLUGGY_CONNECTOR_ID, resolveBankFromAccounts, type ResolvedBank } from './open-finance.banks';
import { institutionStyleFrom, isMissingConversion, mapAccount, mapTransaction, toCalendarDate, type MappedTransaction } from './open-finance.mappers';
import { isConfidentMatch } from '../reconciliation/statement-matcher';
import { resolvePluggyCategory } from './pluggy-category-map';
import type { PositionsGateway } from './positions-gateway';
import { refundService } from '../refunds/refund.service';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { AUTO_DETECTION_WINDOW_DAYS } from '../transfer-detection/transfer-detection.constants';

const DAY_MS = 24 * 60 * 60 * 1000;
const RESYNC_OVERLAP_DAYS = 7;
/** Menor que o intervalo da reconciliacao (1h): igual ou maior pularia uma rodada sim, outra nao. */
const STALE_AFTER_MS = 50 * 60 * 1000;
const RETENTION_MS = 30 * DAY_MS;
const RECONCILE_BATCH = 100;
// O ai-service categoriza em blocos de 40 e ja cobre cache e regras; este teto so limita uma rodada.
const MAX_AI_TRANSACTIONS_PER_RUN = 200;
/** Mais do que isso sumindo de uma vez parece falha de leitura, nao limpeza do banco. */
const MAX_GONE_PER_SYNC = 20;
const CONSENT_EXPIRED_CODE = 'CONSENT_EXPIRED';
const AUTHORIZATION_PENDING_CODE = 'USER_AUTHORIZATION_PENDING';
/** Coleta ainda rodando na Pluggy: o evento volta ao inbox e e checado de novo. */
const COLLECTING_STATUSES = new Set(['UPDATING', 'LOGIN_IN_PROGRESS']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Erros que so se resolvem com a pessoa refazendo a conexao. */
const RECONNECT_CODES = new Set([
  CONSENT_EXPIRED_CODE,
  'INVALID_CREDENTIALS',
  'INVALID_CREDENTIALS_MFA',
  'USER_INPUT_TIMEOUT',
  'ACCOUNT_LOCKED',
  'ACCOUNT_CREDENTIALS_RESET',
  'ACCOUNT_NEEDS_ACTION',
  'USER_AUTHORIZATION_NOT_GRANTED',
  'USER_AUTHORIZATION_REVOKED',
  'USER_AUTHORIZATION_EXPIRED',
]);

type PluggyReader = Pick<
  PluggyClient,
  | 'getItem'
  | 'listAccounts'
  | 'listBills'
  | 'listTransactions'
  | 'listTransactionsByIds'
  | 'listInvestments'
  | 'listLoans'
  | 'disableAutoSync'
  | 'deleteItem'
>;

export type SyncDeps = {
  pluggy: PluggyReader;
  positions: Pick<PositionsGateway, 'syncPositions'>;
  gate: AllowanceGate & {
    getFeatureLimit(userId: string, featureKey: string): Promise<number | null | undefined>;
    hasFeatureAccess(userId: string, featureKey: string): Promise<boolean>;
  };
  consent(userId: string): Promise<{ openFinance?: boolean } | null>;
  categories: {
    findAll(userId: string): Promise<ExistingCategory[]>;
    findAllForCategorization(userId: string): Promise<ExistingCategory[]>;
  };
  categorizer: Pick<TransactionCategorizer, 'resolveRules' | 'categorize'>;
  budgetAlerts: {
    checkInserted(userId: string, transactionIds: string[]): Promise<void>;
  };
  notify(userId: string, event: NotifyUserEvent): Promise<void>;
  now?: () => Date;
};

export type InboxEvent = { event: string; itemId: string | null; payload: unknown };

export class SyncPendingError extends Error {
  constructor() {
    super('coleta ainda em andamento na Pluggy');
    this.name = 'SyncPendingError';
  }
}

type LocalAccount = { id: string; userId: string };
type ExistingRow = Prisma.TransactionGetPayload<object>;
type UpsertOptions = { firstSync: boolean; billIds?: Map<string, string> };
type CreatedRow = {
  id: string;
  source: PluggyTransaction;
  mapped: MappedTransaction & { billingMonth: Date | null };
  categoryId: string | null;
};
/** Categoria decidida sem IA: regra do usuario ou categoria do banco (Pluggy). */
type KnownCategory = {
  categoryId: string | null;
  subCategoryId: string | null;
  categorySource: 'rule' | 'provider';
  categoryConfidence: number | null;
};

type EventPayload = {
  accountId?: string;
  transactionIds?: string[];
  transactionsCreatedAtFrom?: string;
};

export class OpenFinanceSyncService {
  private readonly now: () => Date;

  constructor(private readonly deps: SyncDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async handleEvent({ event, itemId, payload }: InboxEvent): Promise<void> {
    if (!itemId) return;

    const data = payload as EventPayload;

    switch (event) {
      case 'item/created':
      case 'item/updated':
        return this.syncItem(itemId);
      case 'item/sync-requested':
        return this.completeRequestedSync(itemId);
      case 'item/error':
        return this.handleItemError(itemId);
      case 'item/deleted':
        return this.markRevoked(itemId);
      case 'transactions/created':
        return this.refreshTransactions(itemId, data, () =>
          this.deps.pluggy.listTransactions(data.accountId as string, { createdAtFrom: data.transactionsCreatedAtFrom }),
        );
      case 'transactions/updated':
        return this.refreshTransactions(itemId, data, () =>
          this.deps.pluggy.listTransactionsByIds(data.accountId as string, data.transactionIds ?? []),
        );
      case 'transactions/deleted':
        return this.handleDeleted(itemId, data.transactionIds ?? []);
      default:
        return undefined;
    }
  }

  async syncItem(itemId: string): Promise<void> {
    await this.syncFromItem(await this.deps.pluggy.getItem(itemId));
  }

  /** Pedido manual: espera a Pluggy terminar a coleta e entao rele, a menos que o webhook ja tenha feito. */
  private async completeRequestedSync(itemId: string): Promise<void> {
    const connection = await prisma.openFinanceConnection.findUnique({ where: { itemId } });
    if (!connection?.syncRequestedAt) return;
    if (connection.lastSyncedAt && connection.lastSyncedAt >= connection.syncRequestedAt) return;

    const item = await this.deps.pluggy.getItem(itemId);
    if (COLLECTING_STATUSES.has(item.status)) throw new SyncPendingError();

    await this.syncFromItem(item);
  }

  private async syncFromItem(item: PluggyItem): Promise<void> {
    const itemId = item.id;
    const connection = await this.ensureConnection(item);

    if (!connection || connection.status === 'revoked') return;

    if (this.requiresReconnect(item)) {
      await this.markNeedsReconnect(connection, this.isConsentExpired(item) ? CONSENT_EXPIRED_CODE : item.executionStatus);
      return;
    }

    // Consentimento vale a cada coleta, nao so ao conectar: retirado, nada mais entra.
    if (!(await this.isEntitled(connection.userId)) || !(await this.hasConsent(connection.userId))) {
      await this.pause(connection);
      return;
    }

    const firstSync = !connection.lastSyncedAt;
    const accounts = await this.deps.pluggy.listAccounts(itemId);
    // No MeuPluggy o conector e sempre "MeuPluggy": o banco real vem das contas do item.
    const bank = item.connector.id === MEUPLUGGY_CONNECTOR_ID ? resolveBankFromAccounts(accounts) : null;
    const institutionName = bank?.name ?? item.connector.name;
    const institution = await this.upsertInstitution(connection.userId, item, institutionName, bank);

    const createdIds: string[] = [];
    try {
      for (const account of accounts) {
        createdIds.push(...(await this.syncAccount(connection, institution.id, account, firstSync)));
      }

      const [investments, loans] = await Promise.all([
        this.deps.pluggy.listInvestments(itemId),
        this.deps.pluggy.listLoans(itemId),
      ]);
      // Os investimentos chegam por conexao, nao por conta: ficam atrelados a uma conta de investimentos da
      // instituicao (criada aqui quando ainda nao existe).
      const investmentAccountId = investments.length > 0 ? (await this.upsertInvestmentAccount(connection, institution.id)).id : undefined;
      await this.deps.positions.syncPositions(
        connection.userId,
        connection.id,
        institutionName,
        investments,
        loans,
        institution.id,
        investmentAccountId,
      );

      await prisma.openFinanceConnection.update({
        where: { id: connection.id },
        data: {
          status: 'active',
          institutionId: institution.id,
          connectorName: institutionName,
          lastErrorCode: null,
          pausedAt: null,
          consentExpiresAt: item.consentExpiresAt ? new Date(item.consentExpiresAt) : null,
          lastSyncedAt: this.now(),
        },
      });
    } finally {
      // Tambem na falha: na repeticao estas linhas ja existem e o alerta delas nunca mais sairia.
      // Primeira sincronizacao traz ate 12 meses de historico: nada disso e gasto novo para alertar.
      await this.linkAndAlert(connection.userId, firstSync ? [] : createdIds, firstSync);
    }
  }

  /**
   * Melhor esforco: nada aqui derruba o sync. A ordem importa: estorno antes de transferencia (uma devolucao de Pix
   * nao pode virar transferencia entre contas proprias) e o alerta de orcamento por ultimo, com o valor liquido.
   * A primeira carga traz ate 12 meses: os pares dela sao procurados no historico inteiro.
   */
  private async linkAndAlert(userId: string, createdIds: string[], wholeHistory = false): Promise<void> {
    const options = wholeHistory ? { apply: true } : { sinceDays: AUTO_DETECTION_WINDOW_DAYS, apply: true };
    try {
      await refundService.detectForUser(userId, options);
    } catch {
      console.warn('[OpenFinance] vinculo de estornos falhou para o usuario', userId);
    }
    try {
      await transferDetectionService.detectForUser(userId, options);
    } catch {
      console.warn('[OpenFinance] deteccao de transferencias falhou para o usuario', userId);
    }
    try {
      await this.deps.budgetAlerts.checkInserted(userId, createdIds);
    } catch {
      console.warn('[OpenFinance] alerta de orcamento falhou para o usuario', userId);
    }
  }

  /** Devolve os ids das linhas criadas (as que ja existiam so foram atualizadas). */
  async upsertTransactions(account: LocalAccount, transactions: PluggyTransaction[], options: UpsertOptions): Promise<string[]> {
    if (transactions.length === 0) return [];

    const missingConversion = transactions.filter(isMissingConversion).length;
    if (missingConversion > 0) {
      console.warn(`[OpenFinanceSync] ${missingConversion} lancamento(s) em moeda estrangeira sem o valor em reais na conta ${account.id}`);
    }

    const mapped = transactions.map((source) => ({ source, mapped: mapTransaction(source) }));
    const existing = await this.findExisting(account.id, mapped.map((row) => row.mapped));
    const claimed = new Set<string>();
    const categories = await this.deps.categories.findAll(account.userId);
    const aiCategories = await this.deps.categories.findAllForCategorization(account.userId);
    // Regras aprendidas do usuario vencem a categoria do banco.
    const rules = await this.deps.categorizer.resolveRules(
      account.userId,
      mapped.map(({ mapped: row }) => this.toCategorizeInput(row)),
      aiCategories,
    );
    const billingMonthOf = await this.billingMonthResolver(account);
    const created: CreatedRow[] = [];
    // Linhas inseridas pela conciliacao com a fatura: carregadas so se alguma linha do banco ficar sem par.
    let statementRows: ExistingRow[] | undefined;

    for (const [index, row] of mapped.entries()) {
      let match = this.findMatch(existing, row.mapped, claimed);
      let adopted = false;
      if (!match) {
        statementRows ??= await this.findStatementRows(account.id);
        match = this.findStatementRow(statementRows, row.mapped, claimed);
        adopted = match !== undefined;
      }
      const billId = options.billIds?.get(row.source.creditCardMetadata?.billId ?? '');
      const known = this.knownCategory(rules.get(index), row.source, categories);

      if (match) {
        claimed.add(match.id);
        // A linha adotada passa a ser do banco: sai do import da conciliacao (excluir o import nao pode apagar dado do banco).
        // O banco nem sempre reenvia a fatura: vale a que a linha ja tinha.
        await this.updateExisting(match, row.mapped, billId, known, {
          billingMonth: billingMonthOf(row.mapped, billId ?? match.billId),
          ...(adopted ? { importedFileId: null } : {}),
        });
      } else {
        const billingMonth = billingMonthOf(row.mapped, billId);
        created.push(await this.createNew(account, { ...row.mapped, billingMonth }, billId, known, row.source, options.firstSync));
      }
    }

    await this.categorizeWithAi(account.userId, created, aiCategories);

    return created.map((row) => row.id);
  }

  /**
   * Mes da fatura de cada linha do banco: o da fatura vinculada ou, sem ela, o calculado pela data da compra. A
   * previsao do banco (`billForecastDate`, no `billingDate`) nao entra: ora traz o mes do vencimento, ora o anterior.
   */
  private async billingMonthResolver(account: LocalAccount) {
    const cycle = (await loadCardCycles(account.userId, [account.id])).get(account.id);
    const bills = cycle
      ? await prisma.creditCardBill.findMany({ where: { accountId: account.id }, select: { id: true, dueDate: true } })
      : [];
    const dueDates = new Map(bills.map((bill) => [bill.id, bill.dueDate.toISOString().slice(0, 10)]));

    return (row: MappedTransaction, billId: string | null | undefined): Date | null => {
      if (!cycle) return null;
      const month = resolveBillingMonth({
        purchaseDate: row.transactionDate.toISOString().slice(0, 10),
        cycle,
        billDueDate: billId ? dueDates.get(billId) : undefined,
      });
      return month ? calendarDateTimeToDate(month) : null;
    };
  }

  async removeTransactions(userId: string, pluggyIds: string[]): Promise<void> {
    const rows = await prisma.transaction.findMany({
      where: { userId, source: 'open_finance', externalId: { in: pluggyIds } },
    });

    // Linha de um par detectado: a parceira nao pode ficar escondida dos totais para sempre. Remocao pelo banco
    // nao e decisao do usuario: solta a parceira sem travar a deteccao nem gravar dismissed (nao e unflagPair).
    // Sem try/catch: se falhar, nada foi gravado e o webhook e reprocessado (a parceira nao fica escondida).
    if (rows.length > 0) {
      await transferDetectionService.releasePartners(userId, rows.map((row) => row.id));
    }

    for (const row of rows) {
      if (!row.accountId) continue;

      await prisma.openFinanceTombstone.create({
        data: {
          accountId: row.accountId,
          providerId: row.externalProviderId,
          fingerprint: row.fingerprint,
          categoryId: row.categoryId,
          subCategoryId: row.subCategoryId,
          categoryLockedAt: row.categoryLockedAt,
          refundLockedAt: row.refundLockedAt,
          // So o mes escolhido pela pessoa: o calculado sai de novo quando a linha voltar.
          billingMonth: row.billingMonthLockedAt ? row.billingMonth : null,
          billingMonthLockedAt: row.billingMonthLockedAt,
        },
      });
    }

    if (rows.length > 0) {
      await prisma.transaction.deleteMany({ where: { userId, source: 'open_finance', externalId: { in: pluggyIds } } });
    }
  }

  /** Cobre webhook perdido (a Pluggy desiste apos 3 tentativas) e fim de trial, que nao gera evento. */
  async reconcile(): Promise<void> {
    const now = this.now().getTime();
    const stale = await prisma.openFinanceConnection.findMany({
      where: {
        status: { in: ['active', 'error', 'connecting'] },
        OR: [{ lastSyncedAt: { lt: new Date(now - STALE_AFTER_MS) } }, { lastSyncedAt: null }],
      },
      select: { itemId: true },
      orderBy: { lastSyncedAt: { sort: 'asc', nulls: 'first' } },
      take: RECONCILE_BATCH,
    });

    for (const { itemId } of stale) {
      await this.syncItem(itemId).catch((error: unknown) => {
        console.warn(`[OpenFinanceSync] falha ao reconciliar item ${itemId}:`, error instanceof Error ? error.message : error);
      });
    }

    const cutoff = new Date(now - RETENTION_MS);
    await prisma.openFinanceTombstone.deleteMany({ where: { deletedAt: { lt: cutoff } } });
    await prisma.openFinanceWebhookEvent.deleteMany({ where: { status: 'processed', createdAt: { lt: cutoff } } });
  }

  private async syncAccount(
    connection: OpenFinanceConnection,
    institutionId: string,
    account: PluggyAccount,
    firstSync: boolean,
  ): Promise<string[]> {
    const mapped = mapAccount(account);
    const balanceFields = {
      providerBalance: mapped.providerBalance,
      providerBalanceAt: this.now(),
      creditLimit: mapped.creditLimit,
      availableCreditLimit: mapped.availableCreditLimit,
      closeDate: mapped.closeDate,
      dueDate: mapped.dueDate,
    };

    const local = await prisma.account.upsert({
      where: { externalId: account.id },
      // Nome e compartilhamento ficam como a pessoa definiu.
      // O titular e dado do banco (nao editavel pela pessoa): atualiza sempre.
      update: { ...balanceFields, holderName: mapped.holderName, connectionId: connection.id, institutionId },
      create: {
        ...mapped,
        ...balanceFields,
        userId: connection.userId,
        connectionId: connection.id,
        institutionId,
        // Ligar expoe 12 meses de historico ao grupo familiar: sempre decisao explicita.
        sharedWithFamily: false,
      },
    });

    const billIds = mapped.type === 'credit_card' ? await this.syncBills(connection.userId, local.id, account.id) : undefined;
    const { transactions, goneIds } = await this.fetchTransactions(connection, local.id, account.id);
    const target = { id: local.id, userId: connection.userId };

    const createdIds = await this.upsertTransactions(target, transactions, { firstSync, billIds });
    // Depois de gravar: a linha que o banco so recriou com outro id ja foi casada e nao tem mais o id antigo.
    if (goneIds.length > 0) await this.removeTransactions(connection.userId, goneIds);
    await this.confirmClosedInvoices(target);
    return createdIds;
  }

  /**
   * A primeira carga traz o historico inteiro. Depois, a janela por data nao basta: a Pluggy lanca linhas com data
   * antiga (parcela que so aparece no fechamento) e a pendente vira `POSTED` semanas depois. As novas vem por
   * `createdAtFrom`; as pendentes antigas e as recentes que nao vieram sao relidas pelo id, e a que nem assim volta
   * foi apagada pelo banco (`goneIds`), que as vezes recria o lancamento com outro texto e nao avisa.
   */
  private async fetchTransactions(
    connection: OpenFinanceConnection,
    accountId: string,
    pluggyAccountId: string,
  ): Promise<{ transactions: PluggyTransaction[]; goneIds: string[] }> {
    const { pluggy } = this.deps;
    if (!connection.lastSyncedAt) return { transactions: await pluggy.listTransactions(pluggyAccountId, {}), goneIds: [] };

    const fromMs = connection.lastSyncedAt.getTime() - RESYNC_OVERLAP_DAYS * DAY_MS;
    const from = new Date(fromMs).toISOString();
    const recent = await pluggy.listTransactions(pluggyAccountId, { dateFrom: from.slice(0, 10) });
    const created = await pluggy.listTransactions(pluggyAccountId, { createdAtFrom: from });
    const byId = new Map([...recent, ...created].map((row) => [row.id, row]));

    // Um dia de folga: a data local (Brasilia) pode cair fora do corte em UTC da Pluggy.
    const expectedFrom = new Date(`${new Date(fromMs + DAY_MS).toISOString().slice(0, 10)}T00:00:00.000Z`);
    const unseen = (await this.findExpectedExternalIds(accountId, expectedFrom)).filter((id) => !byId.has(id));
    const reread = unseen.length > 0 ? await pluggy.listTransactionsByIds(pluggyAccountId, unseen) : [];

    const transactions = [...byId.values(), ...reread];
    const returned = new Set(reread.map((row) => row.id));
    return { transactions, goneIds: this.confirmedGone(accountId, unseen.filter((id) => !returned.has(id)), transactions.length) };
  }

  /** Conta sem nenhuma resposta ou com sumico em massa nao prova que o banco apagou: na duvida, nada sai. */
  private confirmedGone(accountId: string, ids: string[], received: number): string[] {
    if (received === 0) return [];
    if (ids.length <= MAX_GONE_PER_SYNC) return ids;
    console.warn(`[OpenFinanceSync] ${ids.length} lancamentos da conta ${accountId} nao vieram do banco; nenhum foi removido`);
    return [];
  }

  /** Linhas do banco que a leitura deveria trazer: as pendentes e as recentes, ate hoje (parcela futura fica fora). */
  private async findExpectedExternalIds(accountId: string, recentFrom: Date): Promise<string[]> {
    const rows = await prisma.transaction.findMany({
      where: {
        accountId,
        source: 'open_finance',
        externalId: { not: null },
        OR: [{ status: 'pending' }, { transactionDate: { gte: recentFrom } }],
        transactionDate: { lte: toCalendarDate(this.now().toISOString()) },
      },
      select: { externalId: true },
    });

    return rows.flatMap((row) => (row.externalId ? [row.externalId] : []));
  }

  /**
   * Fatura fechada nao fica pendente, mesmo que o banco ainda diga `PENDING` (a Pluggy so vira `POSTED` no
   * vencimento). Fechada: ja ligada a uma fatura do banco, ou de um mes anterior ao da fatura aberta hoje.
   */
  private async confirmClosedInvoices(account: LocalAccount): Promise<void> {
    const cycle = (await loadCardCycles(account.userId, [account.id])).get(account.id);
    const today = toCalendarDate(this.now().toISOString()).toISOString().slice(0, 10);
    const openMonth = cycle ? calendarDateTimeToDate(billingMonthForPurchase(today, cycle)) : null;

    await prisma.transaction.updateMany({
      where: {
        userId: account.userId,
        accountId: account.id,
        source: 'open_finance',
        status: 'pending',
        OR: [{ billId: { not: null } }, ...(openMonth ? [{ billingMonth: { lt: openMonth } }] : [])],
      },
      data: { status: 'confirmed' },
    });
  }

  private async syncBills(userId: string, accountId: string, pluggyAccountId: string): Promise<Map<string, string>> {
    const bills = await this.deps.pluggy.listBills(pluggyAccountId);
    const ids = new Map<string, string>();

    for (const bill of bills) {
      const local = await this.upsertBill(userId, accountId, bill);
      ids.set(bill.id, local.id);
    }

    return ids;
  }

  private upsertBill(userId: string, accountId: string, bill: PluggyBill) {
    const fields = {
      dueDate: toCalendarDate(bill.dueDate),
      totalAmount: bill.totalAmount,
      minimumPayment: bill.minimumPaymentAmount ?? null,
      financeCharges: (bill.financeCharges ?? []) as unknown as Prisma.InputJsonValue,
    };

    return prisma.creditCardBill.upsert({
      where: { externalId: bill.id },
      update: fields,
      create: { ...fields, userId, accountId, externalId: bill.id },
    });
  }

  private findExisting(accountId: string, rows: MappedTransaction[]): Promise<ExistingRow[]> {
    const providerIds = rows.flatMap((row) => (row.externalProviderId ? [row.externalProviderId] : []));

    return prisma.transaction.findMany({
      where: {
        accountId,
        OR: [
          { externalId: { in: rows.map((row) => row.externalId) } },
          { externalProviderId: { in: providerIds } },
          { fingerprint: { in: rows.map((row) => row.fingerprint) } },
        ],
      },
    });
  }

  private async findStatementRows(accountId: string): Promise<ExistingRow[]> {
    const rows = await prisma.transaction.findMany({ where: { accountId, source: 'statement' } });
    return rows.filter((row) => row.source === 'statement');
  }

  /**
   * Linha que a conciliacao inseriu e que agora chegou do banco: mesmo valor, parcela igual (ou data a ate 3 dias) e
   * estabelecimento parecido. Adota a existente em vez de criar a duplicata.
   */
  private findStatementRow(rows: ExistingRow[], mapped: MappedTransaction, claimed: Set<string>): ExistingRow | undefined {
    if (rows.length === 0) return undefined;

    const incoming = {
      date: mapped.transactionDate.toISOString().slice(0, 10),
      description: mapped.description,
      amountCents: Math.round(mapped.amount * 100),
      type: mapped.type === 'income' ? ('income' as const) : ('expense' as const),
      installmentNumber: mapped.installmentNumber,
      installmentsTotal: mapped.installmentsTotal,
    };

    return rows.find(
      (candidate) =>
        !claimed.has(candidate.id) &&
        isConfidentMatch(incoming, {
          date: candidate.transactionDate.toISOString().slice(0, 10),
          description: candidate.description,
          amountCents: Math.round(Number(candidate.amount) * 100),
          type: candidate.type === 'income' ? 'income' : 'expense',
          installmentNumber: candidate.installmentNumber,
          installmentsTotal: candidate.installmentsTotal,
        }),
    );
  }

  /** Ordem: id da Pluggy, id da instituicao e, sem ele, os atributos da transacao. */
  private findMatch(existing: ExistingRow[], row: MappedTransaction, claimed: Set<string>): ExistingRow | undefined {
    const free = existing.filter((candidate) => !claimed.has(candidate.id));

    return (
      free.find((candidate) => candidate.externalId === row.externalId) ??
      free.find((candidate) => row.externalProviderId && candidate.externalProviderId === row.externalProviderId) ??
      free.find(
        (candidate) =>
          !row.externalProviderId && !candidate.externalProviderId && candidate.fingerprint === row.fingerprint,
      )
    );
  }

  private toCategorizeInput(row: MappedTransaction) {
    // O ai-service trabalha em centavos; `amount` aqui e em reais.
    return { description: row.description, amount: Math.round(row.amount * 100), type: row.type };
  }

  /** Regra do usuario primeiro; sem ela, a categoria do banco. */
  private knownCategory(rule: CategorizeOutput | undefined, source: PluggyTransaction, categories: ExistingCategory[]): KnownCategory | null {
    if (rule?.categoryId) {
      return { categoryId: rule.categoryId, subCategoryId: rule.subCategoryId ?? null, categorySource: 'rule', categoryConfidence: 1 };
    }

    const provider = resolvePluggyCategory(source.categoryId, categories, source);
    return provider ? { ...provider, categorySource: 'provider', categoryConfidence: null } : null;
  }

  private async updateExisting(
    match: ExistingRow,
    row: MappedTransaction,
    billId: string | undefined,
    known: KnownCategory | null,
    extra: { billingMonth: Date | null; importedFileId?: null },
  ): Promise<void> {
    // excludedFromTotals e exclusionReason so sao definidos na criacao: depois disso a palavra e do usuario.
    const { excludedFromTotals: _excluded, exclusionReason: _reason, ...fields } = row;
    const category = !match.categoryId && !match.categoryLockedAt ? known : null;
    const { billingMonth, ...rest } = extra;

    await prisma.transaction.update({
      where: { id: match.id },
      data: { ...fields, merchantKey: merchantKey(row.description), ...(billId ? { billId } : {}), ...(category ?? {}), ...rest },
    });

    // Mes da fatura escolhido pela pessoa: a sincronizacao nao o recalcula. A escrita e condicional porque a
    // linha foi lida no inicio do lote e a pessoa pode te-la ajustado nesse meio tempo.
    if (!match.billingMonthLockedAt && billingMonth?.getTime() !== match.billingMonth?.getTime()) {
      await prisma.transaction.updateMany({ where: { id: match.id, billingMonthLockedAt: null }, data: { billingMonth } });
    }
  }

  private async createNew(
    account: LocalAccount,
    row: MappedTransaction & { billingMonth: Date | null },
    billId: string | undefined,
    known: KnownCategory | null,
    _source: PluggyTransaction,
    firstSync: boolean,
  ): Promise<CreatedRow> {
    // Na primeira sincronizacao nada foi removido ainda, e o historico pode ter milhares de linhas.
    const tombstone = firstSync ? undefined : await this.findTombstone(account.id, row);
    const category = tombstone
      ? {
        categoryId: tombstone.categoryId,
        subCategoryId: tombstone.subCategoryId,
        categoryLockedAt: tombstone.categoryLockedAt,
        refundLockedAt: tombstone.refundLockedAt,
        // A linha voltou com outro id: a categoria escolhida pelo usuario e restaurada como dele.
        ...(tombstone.categoryLockedAt ? { categorySource: 'user' as const } : {}),
      }
      : known;

    // A linha voltou com outro id: o mes da fatura escolhido pela pessoa e restaurado.
    const restored = tombstone?.billingMonthLockedAt
      ? { billingMonth: tombstone.billingMonth, billingMonthLockedAt: tombstone.billingMonthLockedAt }
      : {};
    const stored = { ...row, ...restored };

    const created = await prisma.transaction.create({
      data: { ...stored, merchantKey: merchantKey(row.description), ...(category ?? {}), userId: account.userId, accountId: account.id, billId: billId ?? null },
    });

    if (tombstone) {
      await prisma.openFinanceTombstone.delete({ where: { id: tombstone.id } });
    }

    return { id: created.id, source: _source, mapped: stored, categoryId: category?.categoryId ?? null };
  }

  private async findTombstone(accountId: string, row: MappedTransaction) {
    const tombstones = await prisma.openFinanceTombstone.findMany({
      where: {
        accountId,
        OR: [...(row.externalProviderId ? [{ providerId: row.externalProviderId }] : []), { fingerprint: row.fingerprint }],
      },
    });

    return tombstones[0];
  }

  private async categorizeWithAi(userId: string, created: CreatedRow[], categories: ExistingCategory[]): Promise<void> {
    const pending = created.filter((row) => !row.categoryId).slice(0, MAX_AI_TRANSACTIONS_PER_RUN);
    if (pending.length === 0) return;

    try {
      // Gate (ai_categorization) e consentimento sao verificados pelo categorizador e pelo
      // ai-service; sem categoria a linha segue valida.
      const results = await this.deps.categorizer.categorize(
        userId,
        pending.map(({ mapped }) => ({ ...this.toCategorizeInput(mapped), date: mapped.transactionDate.toISOString().slice(0, 10) })),
        categories,
        { useRules: false }, // as regras ja foram aplicadas no inicio do lote
      );

      for (const [index, result] of results.entries()) {
        const row = pending[index];
        if (!row || !result.categoryId || !result.source) continue;

        row.categoryId = result.categoryId;
        // Condicional: a IA pode demorar, e se o usuario categorizou nesse meio tempo a escolha dele vence.
        await prisma.transaction.updateMany({
          where: { id: row.id, categoryId: null, categoryLockedAt: null },
          data: {
            categoryId: result.categoryId,
            subCategoryId: result.subCategoryId ?? null,
            categorySource: result.source,
            categoryConfidence: result.confidence,
          },
        });
      }
    } catch (error) {
      console.warn('[OpenFinanceSync] categorizacao por IA indisponivel:', error instanceof Error ? error.message : error);
    }
  }

  private async refreshTransactions(
    itemId: string,
    data: EventPayload,
    fetchTransactions: () => Promise<PluggyTransaction[]>,
  ): Promise<void> {
    const local = data.accountId
      ? await prisma.account.findUnique({ where: { externalId: data.accountId }, select: { id: true, userId: true } })
      : null;

    // syncItem resolve os dois casos: conta ainda desconhecida e coleta que precisa pausar.
    if (!local || !(await this.hasConsent(local.userId))) {
      await this.syncItem(itemId);
      return;
    }

    const createdIds = await this.upsertTransactions(local, await fetchTransactions(), { firstSync: false });
    await this.confirmClosedInvoices(local);
    await this.linkAndAlert(local.userId, createdIds);
  }

  private async handleDeleted(itemId: string, transactionIds: string[]): Promise<void> {
    const connection = await prisma.openFinanceConnection.findUnique({ where: { itemId } });
    if (connection) {
      await this.removeTransactions(connection.userId, transactionIds);
    }
  }

  private async handleItemError(itemId: string): Promise<void> {
    const item = await this.deps.pluggy.getItem(itemId);
    const connection = await prisma.openFinanceConnection.findUnique({ where: { itemId } });
    const code = item.error?.code ?? item.executionStatus;

    if (!connection || code === AUTHORIZATION_PENDING_CODE) return;

    if (RECONNECT_CODES.has(code)) {
      await this.markNeedsReconnect(connection, code);
      return;
    }

    await prisma.openFinanceConnection.update({
      where: { id: connection.id },
      data: { status: 'error', lastErrorCode: code },
    });
  }

  private async markRevoked(itemId: string): Promise<void> {
    const connection = await prisma.openFinanceConnection.findUnique({ where: { itemId } });
    if (connection) {
      await prisma.openFinanceConnection.update({ where: { id: connection.id }, data: { status: 'revoked' } });
    }
  }

  private async markNeedsReconnect(connection: OpenFinanceConnection, code: string): Promise<void> {
    await prisma.openFinanceConnection.update({
      where: { id: connection.id },
      data: { status: 'needs_reconnect', lastErrorCode: code },
    });

    if (connection.status === 'needs_reconnect') return;

    const today = this.now().toISOString().slice(0, 10);
    await this.deps.notify(connection.userId, {
      templateKey: 'open-finance-reconnect',
      templateData: { institution: connection.connectorName },
      subject: 'Reconecte seu banco no FinWise',
      fallbackBody: `A conexão com ${connection.connectorName} parou de atualizar. Entre no FinWise e reconecte para manter seus dados em dia.`,
      idempotencyKey: `open-finance-reconnect:${connection.id}:${today}`,
    });
  }

  private async pause(connection: OpenFinanceConnection): Promise<void> {
    await this.deps.pluggy.disableAutoSync(connection.itemId);
    await prisma.openFinanceConnection.update({
      where: { id: connection.id },
      data: { status: 'paused', pausedAt: this.now() },
    });
  }

  private async hasConsent(userId: string): Promise<boolean> {
    const consent = await this.deps.consent(userId);
    return Boolean(consent?.openFinance);
  }

  private async isEntitled(userId: string): Promise<boolean> {
    const limit = await this.deps.gate.getFeatureLimit(userId, FEATURE_KEYS.OPEN_FINANCE_CONNECTIONS);
    return limit !== undefined;
  }

  private isConsentExpired(item: PluggyItem): boolean {
    return Boolean(item.consentExpiresAt && new Date(item.consentExpiresAt) <= this.now());
  }

  private requiresReconnect(item: PluggyItem): boolean {
    return item.status === 'LOGIN_ERROR' || this.isConsentExpired(item);
  }

  private async ensureConnection(item: PluggyItem): Promise<OpenFinanceConnection | null> {
    const existing = await prisma.openFinanceConnection.findUnique({ where: { itemId: item.id } });
    if (existing) return existing;

    // O webhook pode chegar antes do onSuccess, ou o onSuccess nunca disparar. O dono vem
    // do clientUserId gravado no connect token, emitido so pelo backend.
    if (!item.clientUserId || !UUID_PATTERN.test(item.clientUserId)) return null;

    if (!(await hasRoomForConnection(this.deps.gate, item.clientUserId))) {
      await this.deps.pluggy.deleteItem(item.id);
      return null;
    }

    return prisma.openFinanceConnection.create({
      data: {
        userId: item.clientUserId,
        itemId: item.id,
        connectorId: item.connector.id,
        connectorName: item.connector.name,
      },
    });
  }

  /** Uma conta de investimentos por conexao; nome e compartilhamento ficam como a pessoa definir. */
  private upsertInvestmentAccount(connection: OpenFinanceConnection, institutionId: string) {
    return prisma.account.upsert({
      where: { externalId: `investments:${connection.id}` },
      update: { connectionId: connection.id, institutionId },
      create: {
        userId: connection.userId,
        name: 'Investimentos',
        type: 'investment',
        source: 'open_finance',
        externalId: `investments:${connection.id}`,
        connectionId: connection.id,
        institutionId,
        sharedWithFamily: false,
      },
    });
  }

  private upsertInstitution(userId: string, item: PluggyItem, name: string, bank: ResolvedBank | null) {
    const connectorId = item.connector.id;

    return prisma.institution.upsert({
      where: { userId_name: { userId, name } },
      update: { connectorId },
      create: {
        userId,
        name,
        connectorId,
        ...(bank ? { sigla: bank.sigla, color: bank.color } : institutionStyleFrom(item.connector)),
      },
    });
  }
}
